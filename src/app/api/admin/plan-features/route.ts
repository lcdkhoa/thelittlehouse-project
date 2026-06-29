import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { planFeatureSetSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// PUT — set one matrix cell on/off (idempotent upsert).
export async function PUT(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const { planId, featureId, enabled } = planFeatureSetSchema.parse(await req.json());
    const cell = await prisma.planFeature.upsert({
      where: { planId_featureId: { planId, featureId } },
      create: { planId, featureId, enabled },
      update: { enabled },
    });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "plan_feature.set",
      detail: { planId, featureId, enabled },
    });
    return jsonOk(cell);
  } catch (error) {
    return handleApiError(error, "PUT /api/admin/plan-features");
  }
}
