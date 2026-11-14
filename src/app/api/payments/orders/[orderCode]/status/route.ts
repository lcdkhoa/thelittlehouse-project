import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ orderCode: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const user = await requireAuth(req);
    const { orderCode } = await params;

    const order = await prisma.order.findUnique({
      where: { orderCode },
    });

    if (!order) {
      return jsonError(404, "Order not found");
    }

    if (order.userId !== user.id) {
      return jsonError(403, "You do not have permission to view this order");
    }

    return jsonOk({
      status: order.status,
      planKey: order.planKey,
      amount: order.amount,
      provider: order.provider,
    });
  } catch (err) {
    return handleApiError(err, "payments:order-status", req);
  }
}
