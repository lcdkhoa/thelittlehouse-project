import "server-only";
import { DomainError } from "@/lib/api-helpers";
import {
  computeDiscountAmount,
  isDiscountApplicable,
  normalizeDiscountCode,
} from "@/lib/discount-core";
import { prisma } from "@/lib/prisma";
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

  const discount = await prisma.discount.findUnique({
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
    const used = await prisma.order.count({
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
