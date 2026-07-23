import "server-only";
import { DomainError } from "@/lib/api-helpers";
import {
  computeDiscountAmount,
  isDiscountApplicable,
  normalizeDiscountCode,
  pickBestDiscount,
} from "@/lib/discount-core";
import { getTenantDb } from "@/lib/tenant/db";
import type { Discount } from "@prisma/client";

export interface ResolvedDiscount {
  discount: Discount;
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
}

/**
 * Resolve a buyer-typed code against an order (D-153). Every failure — unknown
 * code, inactive, out of window, scope mismatch, minimum not met, caps
 * exhausted — throws the SAME generic `INVALID_CODE` so the endpoint is not a
 * code-enumeration oracle (the validate route is also rate-limited).
 *
 * The per-user cap counts PENDING + PAID orders holding the code, so a buyer
 * can't stack parallel pending orders past their allowance; the total cap is
 * checked here (gate) and counted at PENDING→PAID (applySubscriptionForOrder).
 */
export async function resolveDiscountCode(args: {
  code: string;
  userId: string;
  planKey: string;
  interval: string;
  amount: number;
}): Promise<ResolvedDiscount> {
  const invalid = () => new DomainError("INVALID_CODE", 400);

  const discount = await getTenantDb().discount.findUnique({
    where: { code: normalizeDiscountCode(args.code) },
  });
  if (!discount || discount.kind !== "CODE") throw invalid();

  const ctx = {
    planKey: args.planKey,
    interval: args.interval,
    amount: args.amount,
    now: new Date(),
  };
  if (!isDiscountApplicable(discount, ctx)) throw invalid();

  if (discount.maxRedemptionsPerUser != null) {
    const used = await getTenantDb().order.count({
      where: {
        userId: args.userId,
        discountId: discount.id,
        status: { in: ["PENDING", "PAID"] },
      },
    });
    if (used >= discount.maxRedemptionsPerUser) throw invalid();
  }

  const discountAmount = computeDiscountAmount(args.amount, discount);
  if (discountAmount <= 0) throw invalid();

  return {
    discount,
    originalAmount: args.amount,
    discountAmount,
    finalAmount: args.amount - discountAmount,
  };
}

/**
 * Every AUTO campaign (D-160) that qualifies for this order: active, in window,
 * scope match, minimum met, and — owner decision — both the total AND per-user
 * redemption caps not exhausted. `userId` is optional: the public `/pricing`
 * page shows the headline promo to anonymous visitors, so with no user we skip
 * the per-user count (the authoritative per-user gate is `/upgrade` + checkout,
 * both user-aware).
 */
export async function findApplicableAutoDiscounts(args: {
  userId?: string | null;
  planKey: string;
  interval: string;
  amount: number;
}): Promise<Discount[]> {
  const now = new Date();
  const ctx = {
    planKey: args.planKey,
    interval: args.interval,
    amount: args.amount,
    now,
  };
  const campaigns = await getTenantDb().discount.findMany({
    where: { kind: "AUTO", isActive: true },
  });

  const applicable: Discount[] = [];
  for (const d of campaigns) {
    if (!isDiscountApplicable(d, ctx)) continue;
    if (args.userId && d.maxRedemptionsPerUser != null) {
      const used = await getTenantDb().order.count({
        where: { userId: args.userId, discountId: d.id, status: { in: ["PENDING", "PAID"] } },
      });
      if (used >= d.maxRedemptionsPerUser) continue;
    }
    applicable.push(d);
  }
  return applicable;
}

/**
 * The single discount to apply to an order (D-160). Collects the optional
 * buyer-typed code (still fail-closed: a bad code throws `INVALID_CODE`, never
 * silently falls through to full price) plus every applicable AUTO campaign,
 * then picks the one most favorable to the buyer — no stacking (D-153 #6).
 * Returns null when nothing applies. Used by checkout (with a code) and as the
 * buyer-facing quote for `/upgrade` and `/pricing` (code omitted).
 */
export async function resolveCheckoutDiscount(args: {
  code?: string | null;
  userId?: string | null;
  planKey: string;
  interval: string;
  amount: number;
}): Promise<ResolvedDiscount | null> {
  const candidates: Discount[] = [];

  if (args.code) {
    if (!args.userId) throw new DomainError("INVALID_CODE", 400);
    const resolvedCode = await resolveDiscountCode({
      code: args.code,
      userId: args.userId,
      planKey: args.planKey,
      interval: args.interval,
      amount: args.amount,
    });
    candidates.push(resolvedCode.discount);
  }

  candidates.push(
    ...(await findApplicableAutoDiscounts({
      userId: args.userId,
      planKey: args.planKey,
      interval: args.interval,
      amount: args.amount,
    })),
  );

  const best = pickBestDiscount(args.amount, candidates);
  if (!best) return null;
  return {
    discount: best.discount,
    originalAmount: args.amount,
    discountAmount: best.discountAmount,
    finalAmount: args.amount - best.discountAmount,
  };
}
