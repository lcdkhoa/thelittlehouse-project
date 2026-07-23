import { NextRequest } from "next/server";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { requireAuth } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resolveDiscountCode } from "@/lib/discounts";
import { jsonError, jsonOk, handleApiError } from "@/lib/api-helpers";
import { discountValidatePreviewSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Preview a discount code for the checkout page (D-153). Rate-limited per user
 * and every failure is the same generic INVALID_CODE — no code enumeration.
 * Checkout re-resolves the code itself; this response is display-only.
 */
async function POST$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "discount-validate", limit: 10, windowSec: 60 });

    const { code, planKey, interval } = discountValidatePreviewSchema.parse(await req.json());

    // Same server-side price source as checkout (never trust the client).
    const price = await getTenantDb().planPrice.findFirst({
      where: { plan: { key: planKey, isActive: true }, interval, isActive: true },
    });
    if (!price) return jsonError(400, "INVALID_PLAN");

    const resolved = await resolveDiscountCode({
      code,
      userId: user.id,
      planKey,
      interval,
      amount: price.amount,
    });

    return jsonOk({
      code: resolved.discount.code,
      originalAmount: resolved.originalAmount,
      discountAmount: resolved.discountAmount,
      finalAmount: resolved.finalAmount,
    });
  } catch (err) {
    return handleApiError(err, "payments:discount-validate");
  }
}

export const POST = withTenant(POST$route);
