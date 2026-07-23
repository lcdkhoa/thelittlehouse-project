import { NextRequest } from "next/server";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { requireAuth } from "@/lib/auth";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ orderId: string }> };

async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const user = await requireAuth(req);
    const { orderId } = await params;

    const order = await getTenantDb().order.findUnique({
      where: { id: orderId },
      include: { user: { select: { name: true, email: true } } },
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
      interval: order.interval,
      amount: order.amount,
      originalAmount: order.originalAmount,
      discountAmount: order.discountAmount,
      provider: order.provider,
      status: order.status,
      expiresAt: order.expiresAt,
      createdAt: order.createdAt,
      user: order.user,
    });
  } catch (err) {
    return handleApiError(err, "payments:order-by-id");
  }
}

export const GET = withTenant(GET$route);
