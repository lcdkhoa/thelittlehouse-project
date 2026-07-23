import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { requireProctorOwner } from "@/lib/proctor-config";
import { proctorConfigSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/proctor ────────────────────────────────────────────
// The course's proctoring config (null if never configured). Owner/admin only.
// NOT feature-gated: a downgraded owner must still be able to read — and then
// clear — a config they can no longer create.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireProctorOwner(req, courseId, { gate: false });
    const config = await getTenantDb().courseProctorConfig.findUnique({ where: { courseId } });
    return jsonOk(config);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/proctor");
  }
}

// ─── PUT /api/courses/[id]/proctor ────────────────────────────────────────────
// Upsert the config. The quiz_proctoring gate (resolved on the OWNER's tier) runs
// ONLY when enabling — disabling is always allowed.
async function PUT$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const body = proctorConfigSchema.parse(await req.json());
    await requireProctorOwner(req, courseId, { gate: body.enabled });
    const saved = await getTenantDb().courseProctorConfig.upsert({
      where: { courseId },
      update: body,
      create: { courseId, ...body },
    });
    return jsonOk(saved);
  } catch (error) {
    return handleApiError(error, "PUT /api/courses/[id]/proctor");
  }
}

export const GET = withTenant(GET$route);
export const PUT = withTenant(PUT$route);
