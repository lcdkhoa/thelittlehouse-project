import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { featureUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const data = featureUpdateSchema.parse(await req.json());
    const feature = await prisma.feature.update({ where: { id }, data });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "feature.update",
      detail: { feature: feature.key, changed: data },
    });
    return jsonOk(feature);
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/features/[id]");
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const feature = await prisma.feature.delete({ where: { id } });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "feature.delete",
      detail: { feature: feature.key },
    });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/admin/features/[id]");
  }
}
