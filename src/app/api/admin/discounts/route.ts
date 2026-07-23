import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { normalizeDiscountCode } from "@/lib/discount-core";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { discountCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function GET$route(req: NextRequest) {
  try {
    await requireAdmin(req);
    // _count.orders drives the delete guard in the admin UI (referenced
    // discounts can only be soft-disabled).
    const discounts = await getTenantDb().discount.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { orders: true } } },
    });
    return jsonOk(discounts);
  } catch (error) {
    return handleApiError(error, "GET /api/admin/discounts");
  }
}

async function POST$route(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const { code, kind, ...data } = discountCreateSchema.parse(await req.json());
    const resolvedKind = kind ?? "CODE";
    const discount = await getTenantDb().discount.create({
      data: {
        ...data,
        kind: resolvedKind,
        // AUTO campaigns are auto-applied and carry no code (D-160).
        code: resolvedKind === "CODE" ? normalizeDiscountCode(code!) : null,
      },
    });
    await logAdminAction({
      actor: admin,
      action: "discount.create",
      resource: "discount",
      targetId: discount.id,
      targetLabel: discount.code,
      detail: { discountId: discount.id, code: discount.code },
    });
    return jsonOk(discount, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/admin/discounts");
  }
}

export const GET = withTenant(GET$route);
export const POST = withTenant(POST$route);
