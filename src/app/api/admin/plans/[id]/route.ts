import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { planUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const data = planUpdateSchema.parse(await req.json());
    const plan = await prisma.plan.update({ where: { id }, data });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "plan.update",
      detail: { plan: plan.key, changed: data },
    });
    return jsonOk(plan);
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/plans/[id]");
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const plan = await prisma.plan.delete({ where: { id } });
    invalidateEntitlements();
    await logAdminAction({ actor: admin, action: "plan.delete", detail: { plan: plan.key } });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/admin/plans/[id]");
  }
}
