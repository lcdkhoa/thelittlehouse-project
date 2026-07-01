import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ orderId: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const user = await requireAuth(req);
    const { orderId } = await params;

    const order = await prisma.order.findUnique({
      where: { id: orderId },
    });

    if (!order) {
      return jsonError(404, "Order not found");
    }

    if (order.userId !== user.id && user.role !== "admin") {
      return jsonError(403, "You do not have permission to view this order");
    }

    return jsonOk({
      id: order.id,
      orderCode: order.orderCode,
      planKey: order.planKey,
      amount: order.amount,
      provider: order.provider,
      status: order.status,
      expiresAt: order.expiresAt,
      createdAt: order.createdAt,
    });
  } catch (err) {
    return handleApiError(err, "payments:order-by-id");
  }
}
