import { NextRequest } from "next/server";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { requireAuth } from "@/lib/auth";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ orderCode: string }> };

async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const user = await requireAuth(req);
    const { orderCode } = await params;

    const order = await getTenantDb().order.findUnique({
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
    return handleApiError(err, "payments:order-status");
  }
}

export const GET = withTenant(GET$route);
