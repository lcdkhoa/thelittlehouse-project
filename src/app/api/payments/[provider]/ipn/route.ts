import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getProvider, type PaymentProviderName } from "@/lib/payments";
import { isGatewayEnabled } from "@/lib/payments/config";
import { applySubscriptionForOrder } from "@/lib/subscription";
import { refreshUserSessionCache } from "@/lib/session-cache";
import { handleApiError, jsonError } from "@/lib/api-helpers";
import { logEvent } from "@/lib/observability";
import type { OrderStatus } from "@/lib/status-values";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ provider: string }> };

// VNPay expects a `{ RspCode, Message }` JSON ack on every callback; MoMo (and
// any other provider) just wants an HTTP status. Centralize that split so each
// outcome is written once.
function ipnResponse(
  providerKey: string,
  vnpay: { RspCode: string; Message: string },
  fallback: () => NextResponse,
): NextResponse {
  return providerKey === "VNPAY" ? NextResponse.json(vnpay) : fallback();
}

async function processIpn(req: NextRequest, providerName: string) {
  const providerKey = providerName.toUpperCase();
  if (providerKey !== "MOMO" && providerKey !== "VNPAY") {
    return jsonError(400, "Invalid provider");
  }

  if (!isGatewayEnabled(providerKey)) {
    return jsonError(404, "Not found");
  }

  // Parse parameters: GET query for VNPay, POST body JSON for MoMo
  const paramsMap: Record<string, string> = {};
  if (req.method === "GET") {
    const searchParams = req.nextUrl.searchParams;
    searchParams.forEach((val, key) => {
      paramsMap[key] = val;
    });
  } else {
    try {
      const body = await req.json();
      for (const key of Object.keys(body)) {
        paramsMap[key] = String(body[key]);
      }
    } catch {
      return jsonError(400, "Invalid JSON body");
    }
  }

  const providerInstance = getProvider(providerKey as PaymentProviderName);

  // 1. Verify gateway signature
  const ipnResult = providerInstance.verifyIpn(paramsMap);
  if (!ipnResult.valid) {
    logEvent("warn", "payment", `${providerKey} invalid signature`, { provider: providerKey });
    return ipnResponse(providerKey, { RspCode: "97", Message: "Invalid signature" }, () =>
      jsonError(400, "Invalid signature"),
    );
  }

  // 2. Lookup Order by orderCode
  const order = await prisma.order.findUnique({
    where: { orderCode: ipnResult.orderCode },
  });

  if (!order) {
    logEvent("warn", "payment", `${providerKey} order not found`, {
      orderCode: ipnResult.orderCode,
    });
    return ipnResponse(providerKey, { RspCode: "01", Message: "Order not found" }, () =>
      jsonError(404, "Order not found"),
    );
  }

  // 3. Verify amount and provider (anti-tamper)
  if (ipnResult.amount !== order.amount || order.provider.toUpperCase() !== providerKey) {
    logEvent("warn", "payment", `${providerKey} amount or provider mismatch`, {
      orderCode: ipnResult.orderCode,
    });
    return ipnResponse(providerKey, { RspCode: "04", Message: "Invalid amount or provider" }, () =>
      jsonError(400, "Invalid amount or provider mismatch"),
    );
  }

  // 4. Handle idempotency (order already PAID/applied)
  if (order.status === "PAID" || order.appliedAt !== null) {
    logEvent("info", "payment", `${providerKey} order already confirmed`, {
      orderCode: ipnResult.orderCode,
    });
    return ipnResponse(
      providerKey,
      { RspCode: "02", Message: "Order already confirmed" },
      () => new NextResponse(null, { status: 204 }),
    );
  }

  // 5. Check if gateway reports payment success
  if (!ipnResult.success) {
    logEvent("info", "payment", `${providerKey} payment failed`, {
      orderCode: ipnResult.orderCode,
    });
    await prisma.order.updateMany({
      where: { id: order.id, status: "PENDING" },
      data: {
        status: "FAILED" satisfies OrderStatus,
        rawPayload: paramsMap,
      },
    });

    return ipnResponse(
      providerKey,
      { RspCode: "00", Message: "Confirm success" },
      () => new NextResponse(null, { status: 204 }),
    );
  }

  // 6. Success & Pending: Atomic claim PENDING -> PAID + Grant Tier
  const paidAt = new Date();
  const gatewayTxnRef = ipnResult.gatewayTxnRef;

  const claimResult = await prisma.$transaction(async (tx) => {
    // Atomic check-and-update to status="PAID"
    const updateRes = await tx.order.updateMany({
      where: {
        id: order.id,
        status: "PENDING",
      },
      data: {
        status: "PAID" satisfies OrderStatus,
        paidAt,
        gatewayTxnRef,
        rawPayload: paramsMap,
      },
    });

    // If updateRes.count is 1, it means we are the ones who claimed the transition
    if (updateRes.count === 1) {
      await applySubscriptionForOrder(order.id, tx);
      return { claimed: true as const, status: "PAID" as string };
    }
    const latest = await tx.order.findUnique({
      where: { id: order.id },
      select: { status: true },
    });
    return { claimed: false as const, status: latest?.status ?? order.status };
  });

  // The buyer's sessions cache the old tier (Redis snapshot) — refresh so
  // their next getSession reflects the grant immediately.
  if (claimResult.claimed) {
    await refreshUserSessionCache(order.userId);
    logEvent("info", "payment", `${providerKey} order activated`, {
      orderCode: ipnResult.orderCode,
      amount: ipnResult.amount,
    });
  } else if (claimResult.status === "CANCELED") {
    logEvent("warn", "payment", `${providerKey} ipn on canceled order`, {
      orderCode: ipnResult.orderCode,
      provider: providerKey,
      status: claimResult.status,
    });
  }

  // 6. Success & Pending path
  return ipnResponse(
    providerKey,
    { RspCode: "00", Message: "Confirm success" },
    () => new NextResponse(null, { status: 204 }),
  );
}

// VNPay uses GET callbacks, MoMo POST — both funnel through the same handler.
async function handleIpn(req: NextRequest, params: Params["params"]): Promise<NextResponse> {
  const { provider } = await params;
  try {
    return await processIpn(req, provider);
  } catch (err) {
    console.error(`[IPN Error ${provider}]`, err);
    return ipnResponse(
      provider.toUpperCase(),
      { RspCode: "99", Message: "Input Required/Unknown error" },
      () => handleApiError(err, `payments:ipn:${provider}`, req),
    );
  }
}

export function GET(req: NextRequest, { params }: Params) {
  return handleIpn(req, params);
}

export function POST(req: NextRequest, { params }: Params) {
  return handleIpn(req, params);
}
