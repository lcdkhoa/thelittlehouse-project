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
  getPlanContext,
  grantTierByAdmin,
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

  it("does not crash when the current tier and target plan are both absent from the plan table", async () => {
    // Same rank/price ?? fallback concern as grantTierByAdmin: an unrecognized
    // current tier defaults to rank 0 / monthly 0, and an unrecognized target
    // defaults to rank -1 (always treated as lower) / monthly 0.
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "legacy-gold",
      tierExpiresAt: future,
    });

    const result = await downgradeByCredit("u1", "unknown-plan");

    expect(result.tier).toBe("unknown-plan");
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

  it("records the from-tier as 'free' when the due row's tier is null", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", tier: null, tierExpiresAt: new Date("2020-01-01") },
    ]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    await expireDueSubscriptions(new Date("2026-07-06"));

    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ fromTier: "free" }) }),
    );
  });

  it("logs and skips a user whose transaction throws, but still expires the rest", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u-bad", tier: "premium", tierExpiresAt: new Date("2020-01-01") },
      { id: "u-good", tier: "ultra", tierExpiresAt: new Date("2020-01-01") },
    ]);
    // $transaction is invoked once per due user in this loop; fail the first,
    // succeed the second — a single bad row must never abort the whole sweep.
    let call = 0;
    prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => unknown) => {
      call++;
      if (call === 1) throw new Error("db down");
      return fn(prismaMock);
    });
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    const n = await expireDueSubscriptions(new Date("2026-07-06"));

    expect(n).toBe(1);
    expect(errSpy).toHaveBeenCalledWith(expect.stringContaining("u-bad"), expect.any(Error));
    expect(refreshUserSessionCache).toHaveBeenCalledTimes(1);
    expect(refreshUserSessionCache).toHaveBeenCalledWith("u-good");
    expect(invalidateEntitlements).toHaveBeenCalledOnce();
    errSpy.mockRestore();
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
