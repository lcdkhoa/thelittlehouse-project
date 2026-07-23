import type { NextRequest } from "next/server";
import { DomainError, handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { normalizeDiscountCode } from "@/lib/discount-core";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { discountConsistencySchema, discountUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function GET$route(req: NextRequest, { params }: Params) {
  try {
    await requireAdmin(req);
    const { id } = await params;
    const discount = await getTenantDb().discount.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { orders: true } } },
    });
    return jsonOk(discount);
  } catch (error) {
    return handleApiError(error, "GET /api/admin/discounts/[id]");
  }
}

async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { code, kind, ...data } = discountUpdateSchema.parse(await req.json());

    // Cross-field rules (PERCENT 1–99, maxDiscountAmount only for PERCENT,
    // window ordering, kind↔code pairing) need the merged row — a partial patch
    // alone can't see the fields it doesn't touch.
    const existing = await getTenantDb().discount.findUniqueOrThrow({ where: { id } });
    const resolvedKind = (kind ?? existing.kind) as "CODE" | "AUTO";
    discountConsistencySchema.parse({
      kind: resolvedKind,
      code: code === undefined ? existing.code : code.trim() === "" ? null : code.trim(),
      type: data.type ?? existing.type,
      value: data.value ?? existing.value,
      maxDiscountAmount:
        data.maxDiscountAmount === undefined ? existing.maxDiscountAmount : data.maxDiscountAmount,
      startsAt: data.startsAt === undefined ? existing.startsAt : data.startsAt,
      endsAt: data.endsAt === undefined ? existing.endsAt : data.endsAt,
    });

    // AUTO always nulls the code (also clears it on a CODE→AUTO switch); a CODE
    // only rewrites the code when one was submitted.
    const codeUpdate =
      resolvedKind === "AUTO"
        ? { code: null }
        : code !== undefined
          ? { code: normalizeDiscountCode(code) }
          : {};
    const discount = await getTenantDb().discount.update({
      where: { id },
      data: { ...data, ...(kind !== undefined ? { kind } : {}), ...codeUpdate },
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

async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    // Hard delete only while unused: order history keeps its discount FK
    // (D-153). Referenced discounts are soft-disabled via PATCH isActive=false.
    const orderCount = await getTenantDb().order.count({ where: { discountId: id } });
    if (orderCount > 0) throw new DomainError("DISCOUNT_IN_USE", 409);
    const discount = await getTenantDb().discount.delete({ where: { id } });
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

export const GET = withTenant(GET$route);
export const PATCH = withTenant(PATCH$route);
export const DELETE = withTenant(DELETE$route);
