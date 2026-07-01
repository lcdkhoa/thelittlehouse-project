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

    if (status === "PAID") {
      await prisma.$transaction(async (tx) => {
        // Update order status atomically
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: "PAID",
            paidAt: new Date(),
            rawPayload: { activatedByAdmin: admin.email },
          },
        });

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

      return jsonOk({ success: true, status: "PAID" });
    } else {
      // Cancel order
      await prisma.order.update({
        where: { id: order.id },
        data: {
          status: "CANCELED",
          rawPayload: { canceledByAdmin: admin.email },
        },
      });

      await logAdminAction({
        actor: admin,
        action: "order.cancel",
        targetUserId: order.userId,
        targetEmail: order.user.email,
        detail: { orderCode, orderId: order.id },
      });

      return jsonOk({ success: true, status: "CANCELED" });
    }
  } catch (err) {
    return handleApiError(err, "admin:patch-order-status");
  }
}
