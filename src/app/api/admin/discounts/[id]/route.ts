import type { NextRequest } from "next/server";
import { DomainError, handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { normalizeDiscountCode } from "@/lib/discount-core";
import { prisma } from "@/lib/prisma";
import { discountConsistencySchema, discountUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    await requireAdmin(req);
    const { id } = await params;
    const discount = await prisma.discount.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { orders: true } } },
    });
    return jsonOk(discount);
  } catch (error) {
    return handleApiError(error, "GET /api/admin/discounts/[id]");
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { code, ...data } = discountUpdateSchema.parse(await req.json());

    // Cross-field rules (PERCENT 1–99, maxDiscountAmount only for PERCENT,
    // window ordering) need the merged row — a partial patch alone can't see
    // the fields it doesn't touch.
    const existing = await prisma.discount.findUniqueOrThrow({ where: { id } });
    discountConsistencySchema.parse({
      type: data.type ?? existing.type,
      value: data.value ?? existing.value,
      maxDiscountAmount:
        data.maxDiscountAmount === undefined ? existing.maxDiscountAmount : data.maxDiscountAmount,
      startsAt: data.startsAt === undefined ? existing.startsAt : data.startsAt,
      endsAt: data.endsAt === undefined ? existing.endsAt : data.endsAt,
    });

    const discount = await prisma.discount.update({
      where: { id },
      data: { ...data, ...(code !== undefined ? { code: normalizeDiscountCode(code) } : {}) },
    });
    await logAdminAction({
      actor: admin,
      action: "discount.update",
      resource: "discount",
      targetId: id,
      targetLabel: discount.code,
      detail: { discountId: id, code: discount.code, changed: { ...data, code } },
    });
    return jsonOk(discount);
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/discounts/[id]");
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    // Hard delete only while unused: order history keeps its discount FK
    // (D-153). Referenced discounts are soft-disabled via PATCH isActive=false.
    const orderCount = await prisma.order.count({ where: { discountId: id } });
    if (orderCount > 0) throw new DomainError("DISCOUNT_IN_USE", 409);
    const discount = await prisma.discount.delete({ where: { id } });
    await logAdminAction({
      actor: admin,
      action: "discount.delete",
      resource: "discount",
      targetId: id,
      targetLabel: discount.code,
      detail: { discountId: id, code: discount.code },
    });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/admin/discounts/[id]");
  }
}
