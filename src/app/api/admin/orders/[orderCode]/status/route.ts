import { NextRequest } from "next/server";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { requireAdmin } from "@/lib/auth";
import { applySubscriptionForOrder } from "@/lib/subscription";
import { refreshUserSessionCache } from "@/lib/session-cache";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { adminOrderStatusSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ orderCode: string }> };

async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    const { orderCode } = await params;
    const { status } = adminOrderStatusSchema.parse(await req.json());

    const order = await getTenantDb().order.findUnique({
      where: { orderCode },
      include: { user: true },
    });

    if (!order) {
      return jsonError(404, "Order not found");
    }

    if (order.status !== "PENDING") {
      return jsonError(400, "Order is not pending review");
    }

    // Preserve any existing gateway payload; record the admin action alongside it.
    const prevPayload =
      order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)
        ? (order.rawPayload as Record<string, unknown>)
        : {};

    if (status === "PAID") {
      await getTenantDb().$transaction(async (tx) => {
        // Update order status atomically
        const updateRes = await tx.order.updateMany({
          where: { id: order.id, status: "PENDING" },
          data: {
            status: "PAID",
            paidAt: new Date(),
            rawPayload: { ...prevPayload, activatedByAdmin: admin.email },
          },
        });

        if (updateRes.count === 0) {
          throw new Error("ORDER_NOT_PENDING");
        }

        // Grant subscription entitlement
        await applySubscriptionForOrder(order.id, tx);
      });

      // The buyer's sessions cache the old tier (Redis snapshot) — refresh so
      // their next getSession reflects the grant immediately.
      await refreshUserSessionCache(order.userId);

      await logAdminAction({
        actor: admin,
        action: "order.activate",
        resource: "order",
        targetId: order.userId,
        targetLabel: order.user.email,
        detail: { orderCode, orderId: order.id },
      });

      return jsonOk({ status: "PAID" });
    } else {
      // Cancel order atomically
      const updateRes = await getTenantDb().order.updateMany({
        where: { id: order.id, status: "PENDING" },
        data: {
          status: "CANCELED",
          rawPayload: { ...prevPayload, canceledByAdmin: admin.email },
        },
      });

      if (updateRes.count === 0) {
        return jsonError(400, "Order is not pending review");
      }

      await logAdminAction({
        actor: admin,
        action: "order.cancel",
        resource: "order",
        targetId: order.userId,
        targetLabel: order.user.email,
        detail: { orderCode, orderId: order.id },
      });

      return jsonOk({ status: "CANCELED" });
    }
  } catch (err) {
    if (err instanceof Error && err.message === "ORDER_NOT_PENDING") {
      return jsonError(400, "Order is not pending review");
    }
    return handleApiError(err, "admin:patch-order-status");
  }
}

export const PATCH = withTenant(PATCH$route);
