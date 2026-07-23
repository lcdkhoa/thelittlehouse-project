import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { planUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { monthlyAmount, ...data } = planUpdateSchema.parse(await req.json());
    const plan = await getTenantDb().$transaction(async (tx) => {
      const updated = await tx.plan.update({ where: { id }, data });
      // monthlyAmount lives in PlanPrice (the row /pricing + checkout read):
      // undefined = untouched, null = deactivate (free), number = upsert.
      if (monthlyAmount === null) {
        await tx.planPrice.updateMany({
          where: { planId: id, interval: "MONTH" },
          data: { isActive: false },
        });
      } else if (monthlyAmount !== undefined) {
        await tx.planPrice.upsert({
          where: { planId_interval: { planId: id, interval: "MONTH" } },
          create: { planId: id, interval: "MONTH", amount: monthlyAmount },
          update: { amount: monthlyAmount, isActive: true },
        });
      }
      return updated;
    });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "plan.update",
      resource: "plan",
      targetId: plan.id,
      targetLabel: plan.key,
      detail: { plan: plan.key, changed: { ...data, monthlyAmount } },
    });
    return jsonOk(plan);
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/plans/[id]");
  }
}

async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const plan = await getTenantDb().plan.delete({ where: { id } });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "plan.delete",
      resource: "plan",
      targetId: id,
      targetLabel: plan.key,
      detail: { plan: plan.key },
    });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/admin/plans/[id]");
  }
}

export const PATCH = withTenant(PATCH$route);
export const DELETE = withTenant(DELETE$route);
