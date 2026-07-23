import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { featureDef } from "@/configs/features";
import { featureUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const data = featureUpdateSchema.parse(await req.json());
    const feature = await getTenantDb().feature.update({ where: { id }, data });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "feature.update",
      resource: "feature",
      targetId: feature.id,
      targetLabel: feature.key,
      detail: { feature: feature.key, changed: data },
    });
    return jsonOk(feature);
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/features/[id]");
  }
}

async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const existing = await getTenantDb().feature.findUnique({ where: { id } });
    if (!existing) return jsonError(404, "Resource not found");
    // A feature whose key is declared in FEATURE_REGISTRY is referenced by code
    // (requireFeature/requireWithin/useFeature). Deleting its DB row would leave
    // a live gate pointing at nothing. Refuse — remove the code reference first.
    if (featureDef(existing.key)) {
      return jsonError(
        409,
        "This feature is referenced in code (FEATURE_REGISTRY) and cannot be deleted. Remove the code reference first, then delete it here.",
      );
    }
    const feature = await getTenantDb().feature.delete({ where: { id } });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "feature.delete",
      resource: "feature",
      targetId: id,
      targetLabel: feature.key,
      detail: { feature: feature.key },
    });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/admin/features/[id]");
  }
}

export const PATCH = withTenant(PATCH$route);
export const DELETE = withTenant(DELETE$route);
