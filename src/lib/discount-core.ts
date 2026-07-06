/**
 * Pure discount math — no DB, no request, no "server-only" (D-153). Applicability
 * + amount computation for both discount kinds (CODE now, AUTO campaigns in
 * Phase 2). DB/request wrappers live in the payment routes.
 */

export const DISCOUNT_KINDS = ["CODE", "AUTO"] as const;
export const DISCOUNT_TYPES = ["PERCENT", "FIXED"] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

/** Orders never drop below this (VND) — a discount can shrink but never zero a
 *  total, because no provider (VietQR transfer / MoMo / VNPay) accepts 0đ. */
export const MIN_ORDER_TOTAL = 1000;

/** The fields the math needs; a Prisma `Discount` row satisfies this shape. */
export interface DiscountLike {
  type: string; // "PERCENT" | "FIXED"
  value: number;
  maxDiscountAmount: number | null;
  minOrderAmount: number | null;
  planKeys: string[];
  intervals: string[];
  startsAt: Date | null;
  endsAt: Date | null;
  maxRedemptions: number | null;
  redemptionCount: number;
  isActive: boolean;
}

export interface OrderContext {
  planKey: string;
  interval: string; // "MONTH" | "YEAR"
  amount: number; // pre-discount total (VND)
  now: Date;
}

/**
 * Whether a discount qualifies for this order: active, inside its window,
 * scope match (empty scope = all), minimum met, total cap not exhausted.
 * Per-user caps need a DB count, so they are checked by the caller.
 */
export function isDiscountApplicable(d: DiscountLike, ctx: OrderContext): boolean {
  if (!d.isActive) return false;
  if (d.startsAt && ctx.now < d.startsAt) return false;
  if (d.endsAt && ctx.now > d.endsAt) return false;
  if (d.planKeys.length > 0 && !d.planKeys.includes(ctx.planKey)) return false;
  if (d.intervals.length > 0 && !d.intervals.includes(ctx.interval)) return false;
  if (d.minOrderAmount != null && ctx.amount < d.minOrderAmount) return false;
  if (d.maxRedemptions != null && d.redemptionCount >= d.maxRedemptions) return false;
  return true;
}

/**
 * VND reduction this discount takes off `amount`. PERCENT is capped by
 * `maxDiscountAmount`; both types are clamped so the final total never drops
 * below MIN_ORDER_TOTAL (owner decision D-153: no 0đ orders, clamp not reject).
 */
export function computeDiscountAmount(amount: number, d: DiscountLike): number {
  let cut =
    d.type === "PERCENT"
      ? Math.min(Math.floor((amount * d.value) / 100), d.maxDiscountAmount ?? Infinity)
      : d.value;
  cut = Math.min(cut, Math.max(0, amount - MIN_ORDER_TOTAL));
  return Math.max(0, cut);
}

/**
 * No stacking: exactly one discount per order — the one that saves the buyer
 * the most. Ties break to the earliest-created candidate for determinism.
 * Phase 1 passes a single typed code; Phase 2 adds matching AUTO campaigns.
 */
export function pickBestDiscount<T extends DiscountLike & { createdAt: Date }>(
  amount: number,
  candidates: T[],
): { discount: T; discountAmount: number } | null {
  let best: { discount: T; discountAmount: number } | null = null;
  for (const d of candidates) {
    const cut = computeDiscountAmount(amount, d);
    if (cut <= 0) continue;
    if (
      !best ||
      cut > best.discountAmount ||
      (cut === best.discountAmount && d.createdAt < best.discount.createdAt)
    ) {
      best = { discount: d, discountAmount: cut };
    }
  }
  return best;
}

/** Normalize a user-typed code for storage/lookup (codes are stored UPPERCASE). */
export function normalizeDiscountCode(code: string): string {
  return code.trim().toUpperCase();
}
