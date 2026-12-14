import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * DB-touching subscription orchestration over a mocked Prisma client. The pure
 * grant/downgrade math is tested in subscription-core.test.ts; here we cover the
 * idempotency guards, the event writes, and the expiry sweep.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ invalidateEntitlements: vi.fn() }));
vi.mock("@/lib/session-cache", () => ({ refreshUserSessionCache: vi.fn() }));
vi.mock("@/brands/registry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/brands/registry")>();
  return { ...actual, getBrand: vi.fn(actual.getBrand) };
});
vi.mock("@/lib/subscription-reminders", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/subscription-reminders")>();
  return {
    ...actual,
    loadExpiryContext: vi.fn(),
    deliverExpiryEmail: vi.fn(),
    latestRenewIntervals: vi.fn(async () => new Map()),
  };
});
// api-helpers (DomainError) transitively imports @/lib/auth → keep it light.
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {}
  return { AuthError };
});

import { graceCutoff } from "./subscription-core";
import {
  applySubscriptionForOrder,
  downgradeByCredit,
  expireDueSubscriptions,
  getPlanContext,
  getSubscriptionStatus,
  grantTierByAdmin,
} from "./subscription";
import { getBrand } from "@/brands/registry";
import { nhaNho } from "@/brands/nha-nho";
import { invalidateEntitlements } from "@/lib/entitlements";
import { refreshUserSessionCache } from "@/lib/session-cache";
import {
  deliverExpiryEmail,
  latestRenewIntervals,
  loadExpiryContext,
} from "@/lib/subscription-reminders";

const mockedLoadContext = vi.mocked(loadExpiryContext);
const mockedDeliverEmail = vi.mocked(deliverExpiryEmail);

const future = new Date(Date.now() + 30 * 86_400_000);

function seedPlans() {
  prismaMock.plan.findMany.mockResolvedValue([
    { key: "free", rank: 0, isActive: true, prices: [{ amount: 0 }] },
    { key: "premium", rank: 1, isActive: true, prices: [{ amount: 99000 }] },
    { key: "ultra", rank: 2, isActive: true, prices: [{ amount: 199000 }] },
  ]);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(getBrand).mockReturnValue(nhaNho);
  seedPlans();
  mockedLoadContext.mockImplementation(async (users) => {
    const map = new Map();
    for (const u of users) {
      map.set(u.id, {
        renewPath: `/upgrade?plan=${u.tier ?? "free"}&interval=MONTH`,
        usage: null,
      });
    }
    return map;
  });
  mockedDeliverEmail.mockResolvedValue(true);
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

  it("RENEW: re-buying the live tier preserves the original start date", async () => {
    const started = new Date(Date.now() - 10 * 86_400_000);
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o5",
      status: "PAID",
      appliedAt: null,
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      discountId: null,
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: future,
      tierStartedAt: started,
    });

    await applySubscriptionForOrder("o5", prismaMock);

    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: "RENEW", fromTier: "premium", toTier: "premium" }),
      }),
    );
    // RENEW continues the period → the original start survives.
    expect(prismaMock.user.update.mock.calls[0][0].data.tierStartedAt).toEqual(started);
  });

  it("RENEW with a missing start date falls back to now", async () => {
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o6",
      status: "PAID",
      appliedAt: null,
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      discountId: null,
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: future,
      tierStartedAt: null,
    });

    await applySubscriptionForOrder("o6", prismaMock);

    expect(prismaMock.user.update.mock.calls[0][0].data.tierStartedAt).toBeInstanceOf(Date);
  });

  it("UPGRADE: buying a higher tier records the current tier as fromTier and opens a new period", async () => {
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o7",
      status: "PAID",
      appliedAt: null,
      userId: "u1",
      planKey: "ultra",
      interval: "MONTH",
      discountId: null,
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: future,
      tierStartedAt: new Date(Date.now() - 5 * 86_400_000),
    });

    await applySubscriptionForOrder("o7", prismaMock);

    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ fromTier: "premium", toTier: "ultra" }),
      }),
    );
    // An upgrade starts a fresh period (not a RENEW) → start stamped ~now.
    const startedAt = prismaMock.user.update.mock.calls[0][0].data.tierStartedAt as Date;
    expect(Math.round((Date.now() - startedAt.getTime()) / 1000)).toBeLessThan(5);
  });

  it("treats a current or purchased plan missing from the plan table as free (monthly 0)", async () => {
    // Only "free" comes back from the plan table — the user's current paid tier
    // and the order's purchased tier are both absent (e.g. a plan deleted after
    // purchase). Neither ?? fallback should throw; monthly defaults to 0.
    prismaMock.plan.findMany.mockResolvedValue([{ key: "free", rank: 0, prices: [{ amount: 0 }] }]);
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o8",
      status: "PAID",
      appliedAt: null,
      userId: "u1",
      planKey: "ultra",
      interval: "MONTH",
      discountId: null,
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: future,
      tierStartedAt: new Date(),
    });

    await applySubscriptionForOrder("o8", prismaMock);

    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tier: "ultra" }) }),
    );
  });

  it("records the from-tier as 'free' when the user row's tier is null", async () => {
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o9",
      status: "PAID",
      appliedAt: null,
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      discountId: null,
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: null,
      tierExpiresAt: null,
      tierStartedAt: null,
    });

    await applySubscriptionForOrder("o9", prismaMock);

    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ fromTier: "free" }) }),
    );
  });

  it("cancels only VIETQR PENDING lower-ranked orders of the same user in the same transaction", async () => {
    const orders = [
      { id: "o-applied", userId: "u1", planKey: "ultra", status: "PAID", provider: "VIETQR" },
      { id: "o-lower", userId: "u1", planKey: "premium", status: "PENDING", provider: "VIETQR" },
      { id: "o-momo-lower", userId: "u1", planKey: "premium", status: "PENDING", provider: "MOMO" },
      { id: "o-same", userId: "u1", planKey: "ultra", status: "PENDING", provider: "VIETQR" },
      {
        id: "o-other-user",
        userId: "u2",
        planKey: "premium",
        status: "PENDING",
        provider: "VIETQR",
      },
      { id: "o-paid-lower", userId: "u1", planKey: "premium", status: "PAID", provider: "VIETQR" },
      { id: "o-unranked", userId: "u1", planKey: "legacy", status: "PENDING", provider: "VIETQR" },
    ];
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o-applied",
      status: "PAID",
      appliedAt: null,
      userId: "u1",
      planKey: "ultra",
      interval: "MONTH",
      discountId: null,
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "free",
      tierExpiresAt: null,
      tierStartedAt: null,
    });
    prismaMock.order.updateMany.mockImplementation(
      async ({
        where,
        data,
      }: {
        where: {
          userId: string;
          status: string;
          provider?: string;
          id: { not: string };
          planKey: { in: string[] };
        };
        data: { status: string };
      }) => {
        let count = 0;
        for (const o of orders) {
          if (
            o.userId === where.userId &&
            o.status === where.status &&
            (!where.provider || o.provider === where.provider) &&
            o.id !== where.id.not &&
            where.planKey.in.includes(o.planKey)
          ) {
            o.status = data.status;
            count++;
          }
        }
        return { count };
      },
    );

    await applySubscriptionForOrder("o-applied", prismaMock);

    expect(orders.find((o) => o.id === "o-lower")?.status).toBe("CANCELED");
    expect(orders.find((o) => o.id === "o-momo-lower")?.status).toBe("PENDING");
    expect(orders.find((o) => o.id === "o-same")?.status).toBe("PENDING");
    expect(orders.find((o) => o.id === "o-other-user")?.status).toBe("PENDING");
    expect(orders.find((o) => o.id === "o-paid-lower")?.status).toBe("PAID");
    expect(orders.find((o) => o.id === "o-unranked")?.status).toBe("PENDING");
  });

  it("does not throw when applying premium with no lower pending orders", async () => {
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o-p1",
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
      tierStartedAt: null,
    });
    prismaMock.order.updateMany.mockResolvedValue({ count: 0 });

    await expect(applySubscriptionForOrder("o-p1", prismaMock)).resolves.toBeUndefined();
  });

  describe("grace phase branches (D-471)", () => {
    const EXPIRY = new Date("2026-12-01T00:00:00.000Z");
    const STARTED = new Date("2026-11-01T00:00:00.000Z");
    const NOW = new Date("2026-12-04T00:00:00.000Z");

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it("grace + same tier ⇒ RENEW from old expiry, preserves tierStartedAt", async () => {
      prismaMock.order.findUniqueOrThrow.mockResolvedValue({
        id: "o-g1",
        status: "PAID",
        appliedAt: null,
        userId: "u1",
        planKey: "premium",
        interval: "MONTH",
        discountId: null,
      });
      prismaMock.user.findUniqueOrThrow.mockResolvedValue({
        id: "u1",
        tier: "premium",
        tierExpiresAt: EXPIRY,
        tierStartedAt: STARTED,
      });

      await applySubscriptionForOrder("o-g1", prismaMock);

      expect(prismaMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "u1" },
          data: expect.objectContaining({
            tier: "premium",
            tierExpiresAt: new Date("2026-12-31T00:00:00.000Z"),
            tierStartedAt: STARTED,
          }),
        }),
      );
      expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ type: "RENEW" }) }),
      );
    });

    it("grace + higher tier ⇒ UPGRADE from now (no bonus days), resets tierStartedAt", async () => {
      prismaMock.order.findUniqueOrThrow.mockResolvedValue({
        id: "o-g2",
        status: "PAID",
        appliedAt: null,
        userId: "u1",
        planKey: "ultra",
        interval: "MONTH",
        discountId: null,
      });
      prismaMock.user.findUniqueOrThrow.mockResolvedValue({
        id: "u1",
        tier: "premium",
        tierExpiresAt: EXPIRY,
        tierStartedAt: STARTED,
      });

      await applySubscriptionForOrder("o-g2", prismaMock);

      expect(prismaMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "u1" },
          data: expect.objectContaining({
            tier: "ultra",
            tierExpiresAt: new Date("2027-01-03T00:00:00.000Z"),
            tierStartedAt: NOW,
          }),
        }),
      );
      expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ type: "UPGRADE" }) }),
      );
    });

    it("grace + lower tier ⇒ GRANT from now, resets tierStartedAt", async () => {
      prismaMock.order.findUniqueOrThrow.mockResolvedValue({
        id: "o-g3",
        status: "PAID",
        appliedAt: null,
        userId: "u1",
        planKey: "premium",
        interval: "MONTH",
        discountId: null,
      });
      prismaMock.user.findUniqueOrThrow.mockResolvedValue({
        id: "u1",
        tier: "ultra",
        tierExpiresAt: EXPIRY,
        tierStartedAt: STARTED,
      });

      await applySubscriptionForOrder("o-g3", prismaMock);

      expect(prismaMock.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "u1" },
          data: expect.objectContaining({
            tier: "premium",
            tierExpiresAt: new Date("2027-01-03T00:00:00.000Z"),
            tierStartedAt: NOW,
          }),
        }),
      );
      expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ type: "GRANT" }) }),
      );
    });
  });
});

describe("getPlanContext", () => {
  it("defaults a plan's monthly price to 0 when it has no MONTH price row", async () => {
    prismaMock.plan.findMany.mockResolvedValue([
      { key: "free", rank: 0, prices: [] },
      { key: "premium", rank: 1, prices: [{ amount: 99000 }] },
    ]);

    const { monthly } = await getPlanContext(prismaMock);

    expect(monthly.free).toBe(0);
    expect(monthly.premium).toBe(99000);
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

  it("rejects with 400 errors.subscription.downgradeInvalidPlan for an unknown target plan and writes nothing", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: future,
    });

    await expect(downgradeByCredit("u1", "unknown-plan")).rejects.toMatchObject({
      message: "errors.subscription.downgradeInvalidPlan",
      status: 400,
    });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(prismaMock.subscriptionEvent.create).not.toHaveBeenCalled();
  });

  it("rejects with 400 errors.subscription.downgradeInvalidPlan for a retired lower plan and writes nothing", async () => {
    prismaMock.plan.findMany.mockResolvedValue([
      { key: "free", rank: 0, isActive: true, prices: [{ amount: 0 }] },
      { key: "retired_mid", rank: 1, isActive: false, prices: [{ amount: 50000 }] },
      { key: "ultra", rank: 2, isActive: true, prices: [{ amount: 199000 }] },
    ]);
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: future,
    });

    await expect(downgradeByCredit("u1", "retired_mid")).rejects.toMatchObject({
      message: "errors.subscription.downgradeInvalidPlan",
      status: 400,
    });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(prismaMock.subscriptionEvent.create).not.toHaveBeenCalled();
  });

  it("rejects with 400 errors.subscription.downgradeInvalidPlan for an active lower paid plan with no MONTH price", async () => {
    prismaMock.plan.findMany.mockResolvedValue([
      { key: "free", rank: 0, isActive: true, prices: [{ amount: 0 }] },
      { key: "basic_noprice", rank: 1, isActive: true, prices: [] },
      { key: "ultra", rank: 2, isActive: true, prices: [{ amount: 199000 }] },
    ]);
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: future,
    });

    await expect(downgradeByCredit("u1", "basic_noprice")).rejects.toMatchObject({
      message: "errors.subscription.downgradeInvalidPlan",
      status: 400,
    });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(prismaMock.subscriptionEvent.create).not.toHaveBeenCalled();
  });

  it("allows a user on a retired plan to downgrade to an active lower plan", async () => {
    prismaMock.plan.findMany.mockResolvedValue([
      { key: "free", rank: 0, isActive: true, prices: [{ amount: 0 }] },
      { key: "premium", rank: 1, isActive: true, prices: [{ amount: 99000 }] },
      { key: "legacy_gold", rank: 2, isActive: false, prices: [{ amount: 199000 }] },
    ]);
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "legacy_gold",
      tierExpiresAt: future,
    });

    const result = await downgradeByCredit("u1", "premium");

    expect(result.tier).toBe("premium");
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u1" },
        data: expect.objectContaining({ tier: "premium" }),
      }),
    );
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "DOWNGRADE",
          fromTier: "legacy_gold",
          toTier: "premium",
        }),
      }),
    );
  });

  it("allows downgrading to active free plan (monthly 0)", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: future,
    });

    const result = await downgradeByCredit("u1", "free");

    expect(result.tier).toBe("free");
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u1" },
        data: expect.objectContaining({ tier: "free" }),
      }),
    );
  });

  it("rejects with 409 errors.subscription.downgradeInGrace when the user is in grace", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() - 2 * 86_400_000),
    });

    await expect(downgradeByCredit("u1", "premium")).rejects.toMatchObject({
      message: "errors.subscription.downgradeInGrace",
      status: 409,
    });
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
});

describe("expireDueSubscriptions", () => {
  const NOW = new Date("2026-12-10T02:00:00.000Z");
  const DAY = 86_400_000;

  function makeDueUser(id: string, tier: string | null, tierExpiresAt: Date) {
    return {
      id,
      tier,
      tierExpiresAt,
      email: `${id}@example.com`,
      name: `User ${id}`,
      role: "teacher",
      brandId: null,
      isDemo: false,
      emailVerified: true,
    };
  }

  it("only expires users past the 7-day grace window and sends EXPIRED notification + email", async () => {
    const userA = makeDueUser("uA", "premium", new Date(NOW.getTime() - 3 * DAY));
    const userB = makeDueUser("uB", "ultra", new Date(graceCutoff(NOW).getTime() - 60_000));
    const allUsers = [userA, userB];

    prismaMock.user.findMany.mockImplementation(
      async ({
        where,
      }: {
        where: { OR: Array<{ isDemo?: boolean; tierExpiresAt: { lt: Date } }> };
      }) =>
        allUsers.filter((u) =>
          where.OR.some(
            (c) => (c.isDemo ? u.isDemo : true) && u.tierExpiresAt < c.tierExpiresAt.lt,
          ),
        ),
    );
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
    mockedLoadContext.mockResolvedValueOnce(
      new Map([["uB", { renewPath: "/upgrade?plan=ultra&interval=YEAR", usage: null }]]),
    );

    const res = await expireDueSubscriptions(NOW);

    expect(res).toEqual({ expiredCount: 1, expiredEmailCount: 1 });
    expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
      where: {
        id: "uB",
        tier: { not: "free" },
        OR: [
          { tierExpiresAt: { lt: graceCutoff(NOW) } },
          { isDemo: true, tierExpiresAt: { lt: NOW } },
        ],
      },
      data: {
        tier: "free",
        tierExpiresAt: null,
        tierStartedAt: null,
        expiryReminderFor: null,
        expiryReminderStage: null,
      },
    });
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: "uB", type: "EXPIRE", toTier: "free" }),
      }),
    );
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: "TRANSACTIONAL",
        audience: "USER",
        userId: "uB",
        title: expect.stringContaining("Free"),
        ctaUrl: "/upgrade?plan=ultra&interval=YEAR",
      }),
    });
    expect(refreshUserSessionCache).toHaveBeenCalledTimes(1);
    expect(refreshUserSessionCache).toHaveBeenCalledWith("uB");
    expect(mockedDeliverEmail).toHaveBeenCalledWith(
      userB,
      "EXPIRED",
      expect.objectContaining({ renewPath: "/upgrade?plan=ultra&interval=YEAR" }),
    );
    expect(invalidateEntitlements).toHaveBeenCalledOnce();
  });

  it("returns expiredEmailCount: 0 when deliverExpiryEmail returns false", async () => {
    const userB = makeDueUser("uB", "premium", new Date("2020-01-01T00:00:00Z"));
    prismaMock.user.findMany.mockResolvedValue([userB]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });
    mockedDeliverEmail.mockResolvedValueOnce(false);

    const res = await expireDueSubscriptions(NOW);

    expect(res).toEqual({ expiredCount: 1, expiredEmailCount: 0 });
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
  });

  it("skips a user whose paid tier was renewed between read and write (count 0)", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      makeDueUser("u1", "premium", new Date("2020-01-01T00:00:00Z")),
    ]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 0 });

    const res = await expireDueSubscriptions(NOW);

    expect(res).toEqual({ expiredCount: 0, expiredEmailCount: 0 });
    expect(prismaMock.subscriptionEvent.create).not.toHaveBeenCalled();
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
    expect(mockedDeliverEmail).not.toHaveBeenCalled();
    expect(invalidateEntitlements).not.toHaveBeenCalled();
  });

  it("returns zeros without loading context when nothing is due", async () => {
    prismaMock.user.findMany.mockResolvedValue([]);
    expect(await expireDueSubscriptions(NOW)).toEqual({
      expiredCount: 0,
      expiredEmailCount: 0,
    });
    expect(mockedLoadContext).not.toHaveBeenCalled();
  });

  it("records the from-tier as 'free' when the due row's tier is null", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      makeDueUser("u1", null, new Date("2020-01-01T00:00:00Z")),
    ]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    await expireDueSubscriptions(NOW);

    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ fromTier: "free" }) }),
    );
  });

  it("reports per-user transaction error to error.log (redacted) and still expires the rest", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lh-sub-exp-err-"));
    process.env.LOG_DIR = tmpDir;
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      prismaMock.user.findMany.mockResolvedValue([
        makeDueUser("u-bad", "premium", new Date("2020-01-01T00:00:00Z")),
        makeDueUser("u-good", "ultra", new Date("2020-01-01T00:00:00Z")),
      ]);
      let call = 0;
      prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
        call++;
        if (call === 1) throw new Error("db down for u-bad@example.com");
        return fn(prismaMock);
      });
      prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

      const res = await expireDueSubscriptions(NOW);

      expect(res).toEqual({ expiredCount: 1, expiredEmailCount: 1 });
      expect(refreshUserSessionCache).toHaveBeenCalledTimes(1);
      expect(refreshUserSessionCache).toHaveBeenCalledWith("u-good");
      expect(invalidateEntitlements).toHaveBeenCalledOnce();

      const logFile = path.join(tmpDir, "error.log");
      expect(fs.existsSync(logFile)).toBe(true);
      const last = JSON.parse(fs.readFileSync(logFile, "utf8").trim().split("\n").at(-1)!);
      expect(last.source).toBe("cron");
      expect(last.userId).toBe("u-bad");
      expect(last.msg).toContain("u***@example.com");
      expect(last.msg).not.toContain("u-bad@example.com");
    } finally {
      delete process.env.LOG_DIR;
      fs.rmSync(tmpDir, { recursive: true, force: true });
      errSpy.mockRestore();
    }
  });

  it("demo user expired 1h ago is downgraded with EXPIRE event, no EXPIRED notification or email", async () => {
    const demoUser = {
      ...makeDueUser("u-demo", "ultra", new Date(NOW.getTime() - 3_600_000)),
      isDemo: true,
    };
    const regularGraceSameVnDay = makeDueUser(
      "u-reg-grace",
      "premium",
      new Date(NOW.getTime() - 7 * DAY - 3_600_000),
    );
    const regularPastGrace = makeDueUser(
      "u-reg-past",
      "premium",
      new Date(graceCutoff(NOW).getTime() - 1),
    );
    const allUsers = [demoUser, regularGraceSameVnDay, regularPastGrace];

    prismaMock.user.findMany.mockImplementation(
      async ({ where }: { where: Record<string, unknown> }) => {
        const orClauses = where.OR as Array<{ isDemo?: boolean; tierExpiresAt: { lt: Date } }>;
        return allUsers.filter((u) =>
          orClauses.some(
            (c) => (c.isDemo ? u.isDemo : true) && u.tierExpiresAt < c.tierExpiresAt.lt,
          ),
        );
      },
    );
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    const res = await expireDueSubscriptions(NOW);

    expect(res).toEqual({ expiredCount: 2, expiredEmailCount: 1 });
    // Regular user in grace until 23:59:59.999 VN must not be expired even at 7d + 1h past expiry.
    expect(prismaMock.user.updateMany).toHaveBeenCalledTimes(2);
    expect(prismaMock.user.updateMany).toHaveBeenNthCalledWith(1, {
      where: {
        id: "u-demo",
        tier: { not: "free" },
        OR: [
          { tierExpiresAt: { lt: graceCutoff(NOW) } },
          { isDemo: true, tierExpiresAt: { lt: NOW } },
        ],
      },
      data: {
        tier: "free",
        tierExpiresAt: null,
        tierStartedAt: null,
        expiryReminderFor: null,
        expiryReminderStage: null,
      },
    });
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledTimes(2);
    expect(prismaMock.subscriptionEvent.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({ userId: "u-demo", type: "EXPIRE" }),
      }),
    );
    // Demo user gets NO EXPIRED notification and NO email; regular past-grace user gets both.
    expect(prismaMock.notification.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "u-reg-past" }),
    });
    expect(mockedDeliverEmail).toHaveBeenCalledTimes(1);
    expect(mockedDeliverEmail).toHaveBeenCalledWith(
      regularPastGrace,
      "EXPIRED",
      expect.any(Object),
    );
  });

  it("downgrades admin, banned, and billing-off brand users in DB without sending EXPIRED notification or email", async () => {
    vi.mocked(getBrand).mockImplementation((id) =>
      id === "whitelabel-nobill"
        ? { ...nhaNho, flags: { ...nhaNho.flags, billing: false } }
        : nhaNho,
    );
    const past = new Date(graceCutoff(NOW).getTime() - 60_000);
    const adminUser = { ...makeDueUser("u-admin", "ultra", past), role: "admin" };
    const bannedUser = { ...makeDueUser("u-banned", "premium", past), banned: true };
    const noBillUser = { ...makeDueUser("u-nobill", "ultra", past), brandId: "whitelabel-nobill" };
    prismaMock.user.findMany.mockResolvedValue([adminUser, bannedUser, noBillUser]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    const res = await expireDueSubscriptions(NOW);

    expect(res).toEqual({ expiredCount: 3, expiredEmailCount: 0 });
    expect(prismaMock.user.updateMany).toHaveBeenCalledTimes(3);
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledTimes(3);
    expect(refreshUserSessionCache).toHaveBeenCalledTimes(3);
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
    expect(mockedDeliverEmail).not.toHaveBeenCalled();
  });
});

describe("grantTierByAdmin", () => {
  it("grants a paid tier with an expiry and a start date, and logs an ADMIN event", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "free",
      tierExpiresAt: null,
      tierStartedAt: null,
    });

    const res = await grantTierByAdmin("u1", "ultra", 3);

    expect(res.tier).toBe("ultra");
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u1" },
        data: expect.objectContaining({
          tier: "ultra",
          tierStartedAt: expect.any(Date),
          tierExpiresAt: expect.any(Date),
          expiryReminderFor: null,
          expiryReminderStage: null,
        }),
      }),
    );
    // 3 months = 90 days from now.
    const { tierExpiresAt, tierStartedAt } = prismaMock.user.update.mock.calls[0][0].data;
    expect(Math.round((tierExpiresAt - tierStartedAt) / 86_400_000)).toBe(90);

    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: "ADMIN", toTier: "ultra" }),
      }),
    );
    expect(invalidateEntitlements).toHaveBeenCalled();
    expect(refreshUserSessionCache).toHaveBeenCalledWith("u1");
  });

  it("keeps the original start date when re-granting the same live tier (RENEW)", async () => {
    const started = new Date(Date.now() - 10 * 86_400_000);
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: future,
      tierStartedAt: started,
    });

    await grantTierByAdmin("u1", "premium", 1);

    expect(prismaMock.user.update.mock.calls[0][0].data.tierStartedAt).toEqual(started);
  });

  it("resets to free by nulling both dates", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: future,
      tierStartedAt: new Date(),
    });

    const res = await grantTierByAdmin("u1", "free");

    expect(res).toEqual({ tier: "free", tierExpiresAt: null, tierStartedAt: null });
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          tier: "free",
          tierExpiresAt: null,
          tierStartedAt: null,
          expiryReminderFor: null,
          expiryReminderStage: null,
        },
      }),
    );
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ type: "ADMIN", toTier: "free" }),
      }),
    );
  });

  it("rejects a paid grant with no duration", async () => {
    await expect(grantTierByAdmin("u1", "premium")).rejects.toThrow("ADMIN_GRANT_MONTHS_REQUIRED");
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("falls back to now when re-granting the same live tier (RENEW) with no prior start date", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: future,
      tierStartedAt: null,
    });

    await grantTierByAdmin("u1", "premium", 1);

    const { tierStartedAt } = prismaMock.user.update.mock.calls[0][0].data;
    expect(tierStartedAt).toBeInstanceOf(Date);
    expect(Math.round((Date.now() - tierStartedAt.getTime()) / 1000)).toBeLessThan(5);
  });

  it("records the from-tier as 'free' when the user row's tier is null", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: null,
      tierExpiresAt: null,
      tierStartedAt: null,
    });

    await grantTierByAdmin("u1", "premium", 1);

    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ fromTier: "free" }) }),
    );
  });

  it("cancels only VIETQR PENDING lower-ranked orders of the same user in the same transaction", async () => {
    const orders = [
      {
        id: "o-vietqr-lower",
        userId: "u1",
        planKey: "premium",
        status: "PENDING",
        provider: "VIETQR",
      },
      { id: "o-momo-lower", userId: "u1", planKey: "premium", status: "PENDING", provider: "MOMO" },
      {
        id: "o-vietqr-same",
        userId: "u1",
        planKey: "ultra",
        status: "PENDING",
        provider: "VIETQR",
      },
      {
        id: "o-other-user",
        userId: "u2",
        planKey: "premium",
        status: "PENDING",
        provider: "VIETQR",
      },
    ];
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "free",
      tierExpiresAt: null,
      tierStartedAt: null,
    });
    prismaMock.order.updateMany.mockImplementation(
      async ({
        where,
        data,
      }: {
        where: {
          userId: string;
          status: string;
          provider?: string;
          id?: { not: string };
          planKey: { in: string[] };
        };
        data: { status: string };
      }) => {
        let count = 0;
        for (const o of orders) {
          if (
            o.userId === where.userId &&
            o.status === where.status &&
            (!where.provider || o.provider === where.provider) &&
            (!where.id?.not || o.id !== where.id.not) &&
            where.planKey.in.includes(o.planKey)
          ) {
            o.status = data.status;
            count++;
          }
        }
        return { count };
      },
    );

    await grantTierByAdmin("u1", "ultra", 1);

    expect(orders.find((o) => o.id === "o-vietqr-lower")?.status).toBe("CANCELED");
    expect(orders.find((o) => o.id === "o-momo-lower")?.status).toBe("PENDING");
    expect(orders.find((o) => o.id === "o-vietqr-same")?.status).toBe("PENDING");
    expect(orders.find((o) => o.id === "o-other-user")?.status).toBe("PENDING");
  });
});

describe("tierStartedAt bookkeeping", () => {
  it("stamps a start date when an order grants a tier", async () => {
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
      tierStartedAt: null,
    });

    await applySubscriptionForOrder("o1", prismaMock);

    expect(prismaMock.user.update.mock.calls[0][0].data.tierStartedAt).toBeInstanceOf(Date);
  });

  it("clears the start date when a subscription expires", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", tier: "premium", tierExpiresAt: new Date(0) },
    ]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    await expireDueSubscriptions(new Date());

    expect(prismaMock.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          tier: "free",
          tierExpiresAt: null,
          tierStartedAt: null,
          expiryReminderFor: null,
          expiryReminderStage: null,
        },
      }),
    );
  });
});

describe("grantTierByAdmin — downgrading to a lower paid tier", () => {
  it("grants exactly the chosen term and does NOT carry the pricier plan's leftover days", async () => {
    // 60 days of ultra left. Converting that value would be
    // floor(60 * 199000 / 99000) = 120 bonus days of premium — the purchase-flow
    // rule. An admin grant is not a purchase: "1 tháng" must mean 30 days.
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() + 60 * 86_400_000),
      tierStartedAt: new Date(Date.now() - 30 * 86_400_000),
    });

    await grantTierByAdmin("u1", "premium", 1);

    const { tier, tierStartedAt, tierExpiresAt } = prismaMock.user.update.mock.calls[0][0].data;
    expect(tier).toBe("premium");
    // A downgrade opens a new period: it starts now, not when ultra started.
    expect(Math.round((Date.now() - tierStartedAt.getTime()) / 1000)).toBeLessThan(5);
    expect(Math.round((tierExpiresAt - tierStartedAt) / 86_400_000)).toBe(30);
  });

  it("does not crash when the current tier and target plan are both absent from the plan table", async () => {
    // Covers grantTierByAdmin's rank/price ?? fallbacks: a current tier + target
    // plan key that aren't in the plan table at all (e.g. a retired plan key
    // still stamped on a legacy user row) must not crash — ranks/monthly default
    // to 0 rather than throwing, so the comparison falls through to the grant path.
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "legacy-gold",
      tierExpiresAt: new Date(Date.now() + 10 * 86_400_000),
      tierStartedAt: new Date(),
    });

    const res = await grantTierByAdmin("u1", "unknown-plan", 1);

    expect(res.tier).toBe("unknown-plan");
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tier: "unknown-plan" }) }),
    );
  });

  it("still stacks leftover value when granting a HIGHER tier (an upgrade is a gift, not a demotion)", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: new Date(Date.now() + 30 * 86_400_000),
      tierStartedAt: new Date(),
    });

    await grantTierByAdmin("u1", "ultra", 1);

    const { tierStartedAt, tierExpiresAt } = prismaMock.user.update.mock.calls[0][0].data;
    // 30 granted + floor(30 * 99000 / 199000) = 14 bonus = 44 days.
    expect(Math.round((tierExpiresAt - tierStartedAt) / 86_400_000)).toBe(44);
  });
});

describe("getSubscriptionStatus", () => {
  const NOW = new Date("2026-12-04T02:00:00.000Z");
  const DAY = 86_400_000;

  it("grace (expired 3d ago) returns phase='grace', expiringSoon=false, and renewUrl with latest interval", async () => {
    const expiresAt = new Date(NOW.getTime() - 3 * DAY);
    prismaMock.user.findUnique.mockResolvedValue({ tier: "premium", tierExpiresAt: expiresAt });
    vi.mocked(latestRenewIntervals).mockResolvedValueOnce(new Map([["u1", "YEAR"]]));

    const status = await getSubscriptionStatus("u1", NOW);

    expect(status).toEqual({
      phase: "grace",
      tier: "premium",
      expiresAt: expiresAt.toISOString(),
      graceEndsAt: "2026-12-08T16:59:59.999Z",
      expiringSoon: false,
      renewUrl: "/upgrade?plan=premium&interval=YEAR",
    });
  });

  it("active within 7d (5d left) returns phase='active' and expiringSoon=true", async () => {
    const expiresAt = new Date(NOW.getTime() + 5 * DAY);
    prismaMock.user.findUnique.mockResolvedValue({ tier: "premium", tierExpiresAt: expiresAt });

    const status = await getSubscriptionStatus("u1", NOW);

    expect(status).toEqual({
      phase: "active",
      tier: "premium",
      expiresAt: expiresAt.toISOString(),
      graceEndsAt: "2026-12-16T16:59:59.999Z",
      expiringSoon: true,
      renewUrl: "/upgrade?plan=premium&interval=MONTH",
    });
  });

  it("active beyond 7d (30d left) returns expiringSoon=false", async () => {
    const expiresAt = new Date(NOW.getTime() + 30 * DAY);
    prismaMock.user.findUnique.mockResolvedValue({ tier: "ultra", tierExpiresAt: expiresAt });

    const status = await getSubscriptionStatus("u1", NOW);
    expect(status.phase).toBe("active");
    expect(status.expiringSoon).toBe(false);
  });

  it("paid tier with tierExpiresAt=null returns active, expiringSoon=false, graceEndsAt=null", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ tier: "ultra", tierExpiresAt: null });

    const status = await getSubscriptionStatus("u1", NOW);

    expect(status).toEqual({
      phase: "active",
      tier: "ultra",
      expiresAt: null,
      graceEndsAt: null,
      expiringSoon: false,
      renewUrl: "/upgrade?plan=ultra&interval=MONTH",
    });
  });

  it("expired past grace (8d ago) returns phase='free' and renewUrl=null without querying orders", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      tier: "premium",
      tierExpiresAt: new Date(NOW.getTime() - 8 * DAY),
    });

    const status = await getSubscriptionStatus("u1", NOW);

    expect(status).toEqual({
      phase: "free",
      tier: "free",
      expiresAt: null,
      graceEndsAt: null,
      expiringSoon: false,
      renewUrl: null,
    });
    expect(latestRenewIntervals).not.toHaveBeenCalled();
  });

  it("demo user in grace (expired 1h ago) returns phase='grace' and graceEndsAt=null", async () => {
    const expiresAt = new Date(NOW.getTime() - 3_600_000);
    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: expiresAt,
      isDemo: true,
    });

    const status = await getSubscriptionStatus("u-demo", NOW);

    expect(status).toEqual({
      phase: "grace",
      tier: "ultra",
      expiresAt: expiresAt.toISOString(),
      graceEndsAt: null,
      expiringSoon: false,
      renewUrl: "/upgrade?plan=ultra&interval=MONTH",
    });
  });

  it("missing user returns free status without throwing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    await expect(getSubscriptionStatus("missing", NOW)).resolves.toEqual({
      phase: "free",
      tier: "free",
      expiresAt: null,
      graceEndsAt: null,
      expiringSoon: false,
      renewUrl: null,
    });
  });
});
