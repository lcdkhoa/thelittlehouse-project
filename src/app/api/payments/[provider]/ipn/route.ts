import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getProvider, type PaymentProviderName } from "@/lib/payments";
import { applySubscriptionForOrder } from "@/lib/subscription";
import { handleApiError, jsonError } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ provider: string }> };

async function processIpn(req: NextRequest, providerName: string) {
  const providerKey = providerName.toUpperCase();
  if (providerKey !== "MOMO" && providerKey !== "VNPAY") {
    return jsonError(400, "Invalid provider");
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
    if (providerKey === "VNPAY") {
      return NextResponse.json({ RspCode: "97", Message: "Invalid signature" });
    }
    return jsonError(400, "Invalid signature");
  }

  // 2. Lookup Order by orderCode
  const order = await prisma.order.findUnique({
    where: { orderCode: ipnResult.orderCode },
  });

  if (!order) {
    if (providerKey === "VNPAY") {
      return NextResponse.json({ RspCode: "01", Message: "Order not found" });
    }
    return jsonError(404, "Order not found");
  }

  // 3. Verify amount and provider (anti-tamper)
  if (ipnResult.amount !== order.amount || order.provider.toUpperCase() !== providerKey) {
    if (providerKey === "VNPAY") {
      return NextResponse.json({ RspCode: "04", Message: "Invalid amount or provider" });
    }
    return jsonError(400, "Invalid amount or provider mismatch");
  }

  // 4. Handle idempotency (order already PAID/applied)
  if (order.status === "PAID" || order.appliedAt !== null) {
    if (providerKey === "VNPAY") {
      return NextResponse.json({ RspCode: "02", Message: "Order already confirmed" });
    }
    return new NextResponse(null, { status: 204 });
  }

  // 5. Check if gateway reports payment success
  if (!ipnResult.success) {
    await prisma.order.updateMany({
      where: { id: order.id, status: "PENDING" },
      data: {
        status: "FAILED",
        rawPayload: paramsMap,
      },
    });

    if (providerKey === "VNPAY") {
      return NextResponse.json({ RspCode: "00", Message: "Confirm success" });
    }
    return new NextResponse(null, { status: 204 });
  }

  // 6. Success & Pending: Atomic claim PENDING -> PAID + Grant Tier
  const paidAt = new Date();
  const gatewayTxnRef = ipnResult.gatewayTxnRef;

  await prisma.$transaction(async (tx) => {
    // Atomic check-and-update to status="PAID"
    const updateRes = await tx.order.updateMany({
      where: {
        id: order.id,
        status: "PENDING",
      },
      data: {
        status: "PAID",
        paidAt,
        gatewayTxnRef,
        rawPayload: paramsMap,
      },
    });

    // If updateRes.count is 1, it means we are the ones who claimed the transition
    if (updateRes.count === 1) {
      await applySubscriptionForOrder(order.id, tx);
    }
  });

  if (providerKey === "VNPAY") {
    return NextResponse.json({ RspCode: "00", Message: "Confirm success" });
  }
  return new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest, { params }: Params) {
  const { provider } = await params;
  try {
    return await processIpn(req, provider);
  } catch (err) {
    console.error(`[IPN GET Error ${provider}]`, err);
    if (provider.toUpperCase() === "VNPAY") {
      return NextResponse.json({ RspCode: "99", Message: "Input Required/Unknown error" });
    }
    return handleApiError(err, `payments:ipn:${provider}`);
  }
}

export async function POST(req: NextRequest, { params }: Params) {
  const { provider } = await params;
  try {
    return await processIpn(req, provider);
  } catch (err) {
    console.error(`[IPN POST Error ${provider}]`, err);
    if (provider.toUpperCase() === "VNPAY") {
      return NextResponse.json({ RspCode: "99", Message: "Input Required/Unknown error" });
    }
    return handleApiError(err, `payments:ipn:${provider}`);
  }
}
