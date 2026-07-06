import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { planCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const plans = await prisma.plan.findMany({ orderBy: { rank: "asc" } });
    return jsonOk(plans);
  } catch (error) {
    return handleApiError(error, "GET /api/admin/plans");
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const { monthlyAmount, ...data } = planCreateSchema.parse(await req.json());
    const plan = await prisma.$transaction(async (tx) => {
      const created = await tx.plan.create({ data });
      if (monthlyAmount != null) {
        await tx.planPrice.create({
          data: { planId: created.id, interval: "MONTH", amount: monthlyAmount },
        });
      }
      return created;
    });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "plan.create",
      resource: "plan",
      targetId: plan.id,
      targetLabel: plan.key,
      detail: { plan: plan.key },
    });
    return jsonOk(plan, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/admin/plans");
  }
}
