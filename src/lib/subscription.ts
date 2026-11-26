import "server-only";
import { DomainError } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { invalidateEntitlements } from "@/lib/entitlements";
import { refreshUserSessionCache } from "@/lib/session-cache";
import { addDays, computeDowngrade, computeGrant, effectiveTier } from "@/lib/subscription-core";
import type { SubscriptionEventType } from "@/lib/status-values";

/** Whole months an admin may grant. A month is the canonical 30 days (see subscription-core). */
export const ADMIN_GRANT_MONTHS = [1, 3, 6, 12] as const;

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Db = typeof prisma | PrismaTx;

/** Plan ranks + MONTH prices (VND) keyed by plan key. Free monthly = 0. */
export async function getPlanContext(db: Db = prisma): Promise<{
  ranks: Record<string, number>;
  monthly: Record<string, number>;
}> {
  const plans = await db.plan.findMany({
    select: {
      key: true,
      rank: true,
      prices: { where: { interval: "MONTH" }, select: { amount: true } },
    },
  });
  const ranks: Record<string, number> = {};
  const monthly: Record<string, number> = {};
  for (const p of plans) {
    ranks[p.key] = p.rank;
    monthly[p.key] = p.prices[0]?.amount ?? 0;
  }
  return { ranks, monthly };
}

/**
 * Grant the tier for a PAID order. MUST be called only after the caller has
 * atomically claimed the PENDING→PAID transition (Phase 2 IPN route), inside the
 * same transaction. Idempotency is the caller's responsibility; this function
 * computes + writes once.
 *
 * Because this runs inside the caller's transaction, it cannot refresh the
 * Better Auth session cache itself — the caller MUST call
 * `refreshUserSessionCache(order.userId)` after the transaction commits, or
 * getSession keeps serving the old tier from the Redis snapshot.
 */
export async function applySubscriptionForOrder(orderId: string, tx: PrismaTx): Promise<void> {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  if (order.status !== "PAID") throw new Error("ORDER_NOT_PAID");
  if (order.appliedAt) throw new Error("ORDER_ALREADY_APPLIED");
  const user = await tx.user.findUniqueOrThrow({
    where: { id: order.userId },
    select: { id: true, tier: true, tierExpiresAt: true, tierStartedAt: true },
  });
  const { ranks, monthly } = await getPlanContext(tx);
  const now = new Date();

  const curTier = effectiveTier(user.tier, user.tierExpiresAt, now);
  const result = computeGrant({
    now,
    currentTier: curTier,
    currentExpiresAt: curTier === "free" ? null : user.tierExpiresAt,
    currentMonthly: curTier === "free" ? null : (monthly[curTier] ?? 0),
    purchasedTier: order.planKey,
    purchasedMonthly: monthly[order.planKey] ?? 0,
    interval: order.interval,
    ranks,
  });

  await tx.user.update({
    where: { id: user.id },
    data: {
      tier: result.tier,
      tierExpiresAt: result.expiresAt,
      // A RENEW continues the current period, so its start is preserved; a GRANT
      // or UPGRADE begins a new one.
      tierStartedAt: result.eventType === "RENEW" ? (user.tierStartedAt ?? now) : now,
      expiryReminderFor: null,
      expiryReminderStage: null,
    },
  });
  await tx.order.update({ where: { id: order.id }, data: { appliedAt: now } });
  // Discount redemption is consumed here — the single chokepoint all three
  // PENDING→PAID paths (gateway IPN, VietQR webhook, admin confirm) share
  // (D-153). Unconditional increment: the money was already received at the
  // discounted price, so PAID-time can only count, not reject; the gate is
  // checkout/validate-time. Canceled/expired orders never reach this.
  if (order.discountId) {
    await tx.discount.update({
      where: { id: order.discountId },
      data: { redemptionCount: { increment: 1 } },
    });
  }
  await tx.subscriptionEvent.create({
    data: {
      userId: user.id,
      type: result.eventType,
      fromTier: user.tier ?? "free",
      toTier: result.tier,
      fromExpiresAt: user.tierExpiresAt,
      toExpiresAt: result.expiresAt,
      orderId: order.id,
    },
  });
  invalidateEntitlements();
}

/** Immediate downgrade by converting leftover value to days of a cheaper plan. No payment. */
export async function downgradeByCredit(
  userId: string,
  targetPlanKey: string,
): Promise<{ tier: string; expiresAt: Date }> {
  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, tier: true, tierExpiresAt: true },
    });
    const { ranks, monthly } = await getPlanContext(tx);
    const now = new Date();
    const curTier = effectiveTier(user.tier, user.tierExpiresAt, now);

    if (curTier === "free") throw new DomainError("DOWNGRADE_NO_ACTIVE_PLAN");
    if ((ranks[targetPlanKey] ?? -1) >= (ranks[curTier] ?? 0))
      throw new DomainError("DOWNGRADE_NOT_LOWER");

    const result = computeDowngrade({
      now,
      currentExpiresAt: user.tierExpiresAt,
      currentMonthly: monthly[curTier] ?? 0,
      targetMonthly: monthly[targetPlanKey] ?? 0,
      targetTier: targetPlanKey,
    });

    await tx.user.update({
      where: { id: user.id },
      data: {
        tier: result.tier,
        tierExpiresAt: result.expiresAt,
        // The cheaper plan is a brand-new period, not a continuation.
        tierStartedAt: now,
        expiryReminderFor: null,
        expiryReminderStage: null,
      },
    });
    await tx.subscriptionEvent.create({
      data: {
        userId: user.id,
        type: "DOWNGRADE" satisfies SubscriptionEventType,
        /* v8 ignore next -- unreachable: effectiveTier() forces a nullish user.tier
           to "free", which throws DOWNGRADE_NO_ACTIVE_PLAN above before this line
           can run, so user.tier is always a real (truthy) value here. */
        fromTier: user.tier ?? "free",
        toTier: result.tier,
        fromExpiresAt: user.tierExpiresAt,
        toExpiresAt: result.expiresAt,
      },
    });
    invalidateEntitlements();
    return result;
  });
  await refreshUserSessionCache(userId);
  return result;
}

/**
 * Grant (or reset) a tier from the admin console. This is the ONLY way a user
 * may reach a paid tier without an order — and it always sets an expiry, so an
 * admin grant behaves like any other subscription: it expires, the daily cron
 * warns at 7 days, and `effectiveTier` drops it to free on time. Renewing the
 * same tier or moving UP reuses `computeGrant`, so it stacks/prorates exactly as
 * a purchase would — an upgrade must never rob the user of time they paid for.
 *
 * Moving DOWN is deliberately NOT prorated: the admin picked a term, so the term
 * is what the user gets, starting now. Routing a downgrade through `computeGrant`
 * would convert the pricier plan's leftover value into bonus days on the cheaper
 * one and ADD it to the granted term (60 days of ultra → "1 month" of premium =
 * 150 days), which is purchase semantics, not grant semantics — the admin would
 * be handing out five times what they selected. `computeGrant` never compares
 * ranks because the purchase flow blocks buying a lower tier at checkout; this
 * path has no such gate, so it makes the comparison itself.
 *
 * `planKey === "free"` is the reset path: clears the tier and both dates (leftover
 * time is forfeited, not credited — a user-initiated downgrade that DOES convert
 * value is `downgradeByCredit`).
 */
export async function grantTierByAdmin(
  userId: string,
  planKey: string,
  months?: number,
): Promise<{ tier: string; tierExpiresAt: Date | null; tierStartedAt: Date | null }> {
  if (planKey !== "free" && !months) throw new DomainError("ADMIN_GRANT_MONTHS_REQUIRED");

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, tier: true, tierExpiresAt: true, tierStartedAt: true },
    });
    const now = new Date();

    let next: { tier: string; tierExpiresAt: Date | null; tierStartedAt: Date | null };
    if (planKey === "free") {
      next = { tier: "free", tierExpiresAt: null, tierStartedAt: null };
    } else {
      const { ranks, monthly } = await getPlanContext(tx);
      const curTier = effectiveTier(user.tier, user.tierExpiresAt, now);
      const termDays = (months as number) * 30;

      if ((ranks[planKey] ?? 0) < (ranks[curTier] ?? 0)) {
        // Downgrade: exactly the term the admin chose, starting now. No proration.
        next = {
          tier: planKey,
          tierExpiresAt: addDays(now, termDays),
          tierStartedAt: now,
        };
      } else {
        const grant = computeGrant({
          now,
          currentTier: curTier,
          currentExpiresAt: curTier === "free" ? null : user.tierExpiresAt,
          currentMonthly: curTier === "free" ? null : (monthly[curTier] ?? 0),
          purchasedTier: planKey,
          purchasedMonthly: monthly[planKey] ?? 0,
          interval: "MONTH",
          termDays,
          ranks,
        });
        next = {
          tier: grant.tier,
          tierExpiresAt: grant.expiresAt,
          tierStartedAt: grant.eventType === "RENEW" ? (user.tierStartedAt ?? now) : now,
        };
      }
    }

    await tx.user.update({
      where: { id: user.id },
      data: { ...next, expiryReminderFor: null, expiryReminderStage: null },
    });
    await tx.subscriptionEvent.create({
      data: {
        userId: user.id,
        type: "ADMIN" satisfies SubscriptionEventType,
        fromTier: user.tier ?? "free",
        toTier: next.tier,
        fromExpiresAt: user.tierExpiresAt,
        toExpiresAt: next.tierExpiresAt,
      },
    });
    invalidateEntitlements();
    return next;
  });

  // Better Auth caches the tier in the session snapshot — without this the user
  // keeps their old entitlements until the session refreshes on its own.
  await refreshUserSessionCache(userId);
  return result;
}

/** Flip expired paid users to free. Returns how many were expired. */
export async function expireDueSubscriptions(now: Date = new Date()): Promise<number> {
  const due = await prisma.user.findMany({
    where: { tier: { not: "free" }, tierExpiresAt: { lt: now } },
    select: { id: true, tier: true, tierExpiresAt: true },
  });
  let expiredCount = 0;
  for (const u of due) {
    try {
      const didExpire = await prisma.$transaction(async (tx) => {
        // Conditional update: only expire if the user is STILL on a paid tier
        // that is STILL past its expiry. This guards the read-then-write race
        // where an IPN renews/extends the subscription between the findMany
        // above and this write — without the guard the cron would clobber a
        // just-paid tier back to free and emit a bogus EXPIRE event.
        const { count } = await tx.user.updateMany({
          where: { id: u.id, tier: { not: "free" }, tierExpiresAt: { lt: now } },
          data: {
            tier: "free",
            tierExpiresAt: null,
            tierStartedAt: null,
            expiryReminderFor: null,
            expiryReminderStage: null,
          },
        });
        if (count === 0) return false;
        await tx.subscriptionEvent.create({
          data: {
            userId: u.id,
            type: "EXPIRE" satisfies SubscriptionEventType,
            fromTier: u.tier ?? "free",
            toTier: "free",
            fromExpiresAt: u.tierExpiresAt,
            toExpiresAt: null,
          },
        });
        return true;
      });
      if (didExpire) {
        expiredCount++;
        await refreshUserSessionCache(u.id);
      }
    } catch (err) {
      console.error(`[subscription] Failed to expire subscription for user ${u.id}:`, err);
    }
  }
  if (expiredCount > 0) invalidateEntitlements();
  return expiredCount;
}
