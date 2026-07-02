import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { applySubscriptionForOrder } from "@/lib/subscription";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ orderCode: string }> };

const patchStatusSchema = z.object({
  status: z.enum(["PAID", "CANCELED"]),
});

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    const { orderCode } = await params;
    const body = await req.json();
    const { status } = patchStatusSchema.parse(body);

    const order = await prisma.order.findUnique({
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
      await prisma.$transaction(async (tx) => {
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

      await logAdminAction({
        actor: admin,
        action: "order.activate",
        targetUserId: order.userId,
        targetEmail: order.user.email,
        detail: { orderCode, orderId: order.id },
      });

      return jsonOk({ status: "PAID" });
    } else {
      // Cancel order atomically
      const updateRes = await prisma.order.updateMany({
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
        targetUserId: order.userId,
        targetEmail: order.user.email,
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
