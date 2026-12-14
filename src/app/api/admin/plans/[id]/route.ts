import type { NextRequest } from "next/server";
import { DomainError, handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { applyPlanPrices } from "@/lib/plan-prices";
import { prisma } from "@/lib/prisma";
import { planUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { prices, ...data } = planUpdateSchema.parse(await req.json());
    if (data.key !== undefined || data.isActive === false) {
      const existing = await prisma.plan.findUnique({
        where: { id },
        select: { key: true },
      });
      if (existing) {
        if (data.key !== undefined && data.key !== existing.key) {
          throw new DomainError("errors.plan.keyImmutable", 409);
        }
        if (data.isActive === false && existing.key === "free") {
          throw new DomainError("errors.plan.freeAlwaysActive", 409);
        }
      }
    }
    const plan = await prisma.$transaction(async (tx) => {
      const updated = await tx.plan.update({ where: { id }, data });
      // Prices live in PlanPrice (the rows /pricing + checkout read), one row per
      // term: an omitted term is untouched, `amount: null` stops selling it.
      await applyPlanPrices(tx, id, prices);
      return updated;
    });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "plan.update",
      resource: "plan",
      targetId: plan.id,
      targetLabel: plan.key,
      detail: { plan: plan.key, changed: { ...data, prices } },
    });
    return jsonOk(plan);
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/plans/[id]", req);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const existing = await prisma.plan.findUnique({
      where: { id },
      select: { key: true, isActive: true },
    });
    if (existing) {
      if (existing.key === "free") {
        throw new DomainError("errors.plan.freeUndeletable", 409);
      }
      if (existing.isActive === true) {
        throw new DomainError("errors.plan.deactivateFirst", 409);
      }
      const [userCount, orderCount] = await Promise.all([
        prisma.user.count({ where: { tier: existing.key } }),
        prisma.order.count({ where: { planKey: existing.key } }),
      ]);
      if (userCount > 0 || orderCount > 0) {
        throw new DomainError("errors.plan.inUse", 409);
      }
    }
    const plan = await prisma.plan.delete({ where: { id } });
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
    return handleApiError(error, "DELETE /api/admin/plans/[id]", req);
  }
}
