import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { planFeatureSetSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// PUT — set one matrix cell (idempotent upsert). value is validated against the
// feature's valueType: number → integer-string, enum → one of enumOptions, boolean → null.
async function PUT$route(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const { planId, featureId, enabled, value } = planFeatureSetSchema.parse(await req.json());

    const feature = await getTenantDb().feature.findUnique({
      where: { id: featureId },
      select: { valueType: true, enumOptions: true },
    });
    if (!feature) return jsonError(404, "feature not found");

    let normalized: string | null = null;
    if (feature.valueType === "number") {
      if (value != null && !Number.isFinite(Number.parseInt(value, 10))) {
        return jsonError(400, "value must be an integer");
      }
      normalized = value ?? null;
    } else if (feature.valueType === "enum") {
      if (value != null && !feature.enumOptions.includes(value)) {
        return jsonError(400, "value must be one of the feature's options");
      }
      normalized = value ?? null;
    } // boolean → normalized stays null

    const cell = await getTenantDb().planFeature.upsert({
      where: { planId_featureId: { planId, featureId } },
      create: { planId, featureId, enabled, value: normalized },
      update: { enabled, value: normalized },
    });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "plan_feature.set",
      resource: "plan_feature",
      targetId: planId,
      detail: { planId, featureId, enabled, value: normalized },
    });
    return jsonOk(cell);
  } catch (error) {
    return handleApiError(error, "PUT /api/admin/plan-features");
  }
}

export const PUT = withTenant(PUT$route);
