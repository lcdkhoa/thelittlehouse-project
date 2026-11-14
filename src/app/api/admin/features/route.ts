import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { featureCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const features = await prisma.feature.findMany({ orderBy: { order: "asc" } });
    return jsonOk(features);
  } catch (error) {
    return handleApiError(error, "GET /api/admin/features", req);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const data = featureCreateSchema.parse(await req.json());
    const feature = await prisma.feature.create({ data });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "feature.create",
      resource: "feature",
      targetId: feature.id,
      targetLabel: feature.key,
      detail: { feature: feature.key },
    });
    return jsonOk(feature, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/admin/features", req);
  }
}
