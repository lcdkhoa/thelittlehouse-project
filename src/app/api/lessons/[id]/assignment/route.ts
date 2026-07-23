import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { getTenantDb } from "@/lib/tenant/db";
import { assignmentSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id]/assignment ─────────────────────────────────────────
// Assignment config for a lesson. Config (incl. the rubric) is shown to learners
// too — knowing the grading criteria up front is intentional. Gated on module
// unlock for non-owners. Returns null when no assignment exists yet.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const gate = await getLessonGate(id, ctx.user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const assignment = await getTenantDb().assignment.findUnique({ where: { lessonId: id } });
    return jsonOk(assignment);
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/assignment");
  }
}

// ─── PUT /api/lessons/[id]/assignment ─────────────────────────────────────────
// Owner/admin create/update the assignment config. A non-null rubric is plan-
// gated (grading_rubric); clearing it is never gated. Rubric criteria points
// must sum to maxPoints.
async function PUT$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "assignment", { courseId: ctx.courseId });
    const data = assignmentSchema.parse(await req.json());

    if (data.rubric) {
      // Attaching a rubric is a premium+ capability, resolved on the course
      // OWNER's tier — an ACCEPTED co-teacher passes requirePermission, and the
      // owner's plan decides what their course may contain (D-203).
      await requireFeatureForTier(ctx.ownerTier, FEATURES.GRADING_RUBRIC);
      const sum = data.rubric.criteria.reduce((acc, c) => acc + c.maxPoints, 0);
      if (sum !== data.maxPoints) {
        return jsonError(400, "Rubric criteria points must sum to the assignment's max points");
      }
    }

    const rubric = data.rubric ? (data.rubric as Prisma.InputJsonValue) : Prisma.JsonNull;
    const values = {
      maxPoints: data.maxPoints,
      dueAt: data.dueAt ?? null,
      allowLate: data.allowLate,
      submissionTypes: data.submissionTypes,
      maxFileSizeMB: data.maxFileSizeMB,
      maxFiles: data.maxFiles,
      rubric,
    };
    const assignment = await getTenantDb().assignment.upsert({
      where: { lessonId: id },
      update: values,
      create: { lessonId: id, ...values },
    });
    return jsonOk(assignment);
  } catch (error) {
    return handleApiError(error, "PUT /api/lessons/[id]/assignment");
  }
}

// ─── DELETE /api/lessons/[id]/assignment ──────────────────────────────────────
// Owner/admin remove the assignment config. Submissions cascade via the FK.
// Idempotent.
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "assignment", { courseId: ctx.courseId });
    await getTenantDb().assignment.deleteMany({ where: { lessonId: id } });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/lessons/[id]/assignment");
  }
}

export const GET = withTenant(GET$route);
export const PUT = withTenant(PUT$route);
export const DELETE = withTenant(DELETE$route);
