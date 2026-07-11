import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * DB-touching subscription orchestration over a mocked Prisma client. The pure
 * grant/downgrade math is tested in subscription-core.test.ts; here we cover the
 * idempotency guards, the event writes, and the expiry sweep.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ invalidateEntitlements: vi.fn() }));
vi.mock("@/lib/session-cache", () => ({ refreshUserSessionCache: vi.fn() }));
// api-helpers (DomainError) transitively imports @/lib/auth → keep it light.
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {}
  return { AuthError };
});

import {
  applySubscriptionForOrder,
  downgradeByCredit,
  expireDueSubscriptions,
} from "./subscription";
import { invalidateEntitlements } from "@/lib/entitlements";
import { refreshUserSessionCache } from "@/lib/session-cache";

const future = new Date(Date.now() + 30 * 86_400_000);

function seedPlans() {
  prismaMock.plan.findMany.mockResolvedValue([
    { key: "free", rank: 0, prices: [{ amount: 0 }] },
    { key: "premium", rank: 1, prices: [{ amount: 99000 }] },
    { key: "ultra", rank: 2, prices: [{ amount: 199000 }] },
  ]);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  seedPlans();
});

describe("applySubscriptionForOrder", () => {
  it("grants the tier, stamps appliedAt, writes one event, invalidates the cache", async () => {
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o1",
      status: "PAID",
      appliedAt: null,
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      discountId: null,
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "free",
      tierExpiresAt: null,
    });

    await applySubscriptionForOrder("o1", prismaMock);

    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u1" },
        data: expect.objectContaining({ tier: "premium" }),
      }),
    );
    expect(prismaMock.order.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "o1" } }),
    );
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: "GRANT", toTier: "premium" }),
      }),
    );
    expect(invalidateEntitlements).toHaveBeenCalledOnce();
  });

  it("consumes a discount redemption when the order carries one", async () => {
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o2",
      status: "PAID",
      appliedAt: null,
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      discountId: "d1",
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "free",
      tierExpiresAt: null,
    });

    await applySubscriptionForOrder("o2", prismaMock);

    expect(prismaMock.discount.update).toHaveBeenCalledWith({
      where: { id: "d1" },
      data: { redemptionCount: { increment: 1 } },
    });
  });

  it("throws ORDER_NOT_PAID for an unpaid order", async () => {
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o3",
      status: "PENDING",
      appliedAt: null,
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
    });
    await expect(applySubscriptionForOrder("o3", prismaMock)).rejects.toThrow("ORDER_NOT_PAID");
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("throws ORDER_ALREADY_APPLIED when appliedAt is already set", async () => {
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o4",
      status: "PAID",
      appliedAt: new Date(),
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
    });
    await expect(applySubscriptionForOrder("o4", prismaMock)).rejects.toThrow(
      "ORDER_ALREADY_APPLIED",
    );
  });
});

describe("downgradeByCredit", () => {
  it("converts leftover value to days of the cheaper plan", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: future,
    });

    const result = await downgradeByCredit("u1", "premium");

    expect(result.tier).toBe("premium");
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ type: "DOWNGRADE" }) }),
    );
    expect(refreshUserSessionCache).toHaveBeenCalledWith("u1");
  });

  it("rejects when the user has no active paid plan", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "free",
      tierExpiresAt: null,
    });
    await expect(downgradeByCredit("u1", "premium")).rejects.toThrow("DOWNGRADE_NO_ACTIVE_PLAN");
  });

  it("rejects a target that is not strictly lower", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: future,
    });
    await expect(downgradeByCredit("u1", "ultra")).rejects.toThrow("DOWNGRADE_NOT_LOWER");
  });
});

describe("expireDueSubscriptions", () => {
  it("expires due users and returns the count", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", tier: "premium", tierExpiresAt: new Date("2020-01-01") },
      { id: "u2", tier: "ultra", tierExpiresAt: new Date("2020-01-01") },
    ]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    const n = await expireDueSubscriptions(new Date("2026-07-06"));

    expect(n).toBe(2);
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledTimes(2);
    expect(refreshUserSessionCache).toHaveBeenCalledTimes(2);
    expect(invalidateEntitlements).toHaveBeenCalledOnce();
  });

  it("skips a user whose paid tier was renewed between read and write (count 0)", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", tier: "premium", tierExpiresAt: new Date("2020-01-01") },
    ]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 0 });

    const n = await expireDueSubscriptions(new Date("2026-07-06"));

    expect(n).toBe(0);
    expect(prismaMock.subscriptionEvent.create).not.toHaveBeenCalled();
    expect(invalidateEntitlements).not.toHaveBeenCalled();
  });

  it("returns 0 when nothing is due", async () => {
    prismaMock.user.findMany.mockResolvedValue([]);
    expect(await expireDueSubscriptions(new Date())).toBe(0);
  });
});
