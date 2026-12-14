import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getProvider, type PaymentProviderName } from "@/lib/payments";
import { appBaseUrl, isGatewayEnabled } from "@/lib/payments/config";
import { getPlanContext } from "@/lib/subscription";
import { effectiveTier, subscriptionPhase } from "@/lib/subscription-core";
import { DomainError, jsonOk, jsonError, handleApiError } from "@/lib/api-helpers";
import { sendEmail } from "@/lib/email";
import { adminOrderNotificationEmail } from "@/lib/email/templates";
import { resolveCheckoutDiscount } from "@/lib/discounts";
import { clientIp } from "@/lib/client-ip";
import { checkoutSchema } from "@/lib/validation";
import type { OrderStatus } from "@/lib/status-values";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    // Abuse brake: cap pending-order creation per user (VietQR also emails the
    // admin on each checkout, so unbounded requests are a spam vector).
    await enforceRateLimit(user.id, { name: "checkout", limit: 8, windowSec: 60 });

    const body = await req.json();
    const { planKey, interval, provider, discountCode } = checkoutSchema.parse(body);

    if ((provider === "MOMO" || provider === "VNPAY") && !isGatewayEnabled(provider)) {
      throw new DomainError("PAYMENT_PROVIDER_DISABLED", 400, "provider");
    }

    // Compute price from active PlanPrice (never trust the client)
    const price = await prisma.planPrice.findFirst({
      where: {
        plan: { key: planKey, isActive: true },
        interval,
        isActive: true,
      },
      include: { plan: true },
    });

    if (!price || planKey === "free" || price.amount <= 0) {
      return jsonError(400, "INVALID_PLAN");
    }

    // Check tier rank transitions (upgrade/renew while active; grace allows buying any tier)
    const { ranks } = await getPlanContext();
    const now = new Date();
    const phase = subscriptionPhase(user.tier, user.tierExpiresAt, now);
    const currentTier = effectiveTier(user.tier, user.tierExpiresAt, now);
    const currentRank = ranks[currentTier] ?? 0;
    const targetRank = ranks[planKey] ?? 0;

    if (phase !== "grace" && targetRank < currentRank) {
      return jsonError(400, "INVALID_TRANSITION");
    }

    // Discount (D-153/D-160): server re-resolves the price — it applies the best
    // of the optional buyer-typed code and any active AUTO campaign (no
    // stacking, best-for-buyer). An invalid *typed* code fails the checkout
    // closed (400 INVALID_CODE via handleApiError) instead of silently charging
    // full price; AUTO campaigns auto-apply even with no code. Order.amount
    // stays the FINAL payable amount so the QR / IPN / webhook checks are
    // untouched.
    const resolvedDiscount = await resolveCheckoutDiscount({
      code: discountCode,
      userId: user.id,
      planKey,
      interval,
      amount: price.amount,
    });
    const finalAmount = resolvedDiscount?.finalAmount ?? price.amount;
    if (finalAmount <= 0) {
      return jsonError(400, "INVALID_PLAN");
    }

    // Create unique orderCode and order in DB.
    // VietQR is a manual bank transfer confirmed by an admin — there is no
    // gateway payment link to expire, so it gets no TTL (D-117). MoMo/VNPay keep
    // the 15-minute link TTL.
    const orderCode = `LH${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
    const expiresAt = provider === "VIETQR" ? null : new Date(Date.now() + 15 * 60 * 1000);

    const order = await prisma.order.create({
      data: {
        orderCode,
        userId: user.id,
        planKey,
        interval,
        amount: finalAmount,
        currency: "VND",
        provider,
        status: "PENDING" satisfies OrderStatus,
        expiresAt,
        // Discount snapshot — frozen here so later edits to the Discount row
        // never rewrite order history.
        ...(resolvedDiscount
          ? {
              discountId: resolvedDiscount.discount.id,
              originalAmount: resolvedDiscount.originalAmount,
              discountAmount: resolvedDiscount.discountAmount,
            }
          : {}),
      },
    });

    // Determine return and IPN URLs
    const appUrl = appBaseUrl();
    const returnUrl = `${appUrl}/payment/result`;
    const ipnUrl = `${appUrl}/api/payments/${provider.toLowerCase()}/ipn`;

    // Caller IP for the gateway (D-455 F4). Gateways need a value, so fall back to loopback.
    const callerIp = clientIp(req);
    const gatewayIp = callerIp === "anonymous" ? "127.0.0.1" : callerIp;

    // Call payment provider adapter
    const paymentProvider = getProvider(provider as PaymentProviderName);
    const { redirectUrl } = await paymentProvider.createPayment(
      {
        orderCode: order.orderCode,
        amount: order.amount,
        planKey: order.planKey,
        interval: order.interval,
      },
      {
        returnUrl,
        ipnUrl,
        clientIp: gatewayIp,
      },
    );

    // If payment is via manual VietQR transfer, notify admin via email
    if (provider === "VIETQR") {
      try {
        const adminEmail = process.env.ADMIN_EMAIL;
        if (adminEmail) {
          const dbUser = await prisma.user.findUnique({
            where: { id: user.id },
            select: { name: true },
          });
          const emailTemplate = adminOrderNotificationEmail(adminEmail, order, {
            name: dbUser?.name ?? "Chưa đặt tên",
            email: user.email,
          });
          await sendEmail(emailTemplate);
        } else {
          console.warn("[checkout] process.env.ADMIN_EMAIL is not configured");
        }
      } catch (emailErr) {
        console.error("[checkout] failed to send admin email alert:", emailErr);
      }
    }

    return jsonOk({ orderCode: order.orderCode, redirectUrl });
  } catch (err) {
    return handleApiError(err, "payments:checkout", req);
  }
}
