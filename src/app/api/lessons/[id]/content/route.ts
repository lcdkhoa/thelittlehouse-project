import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { lessonContentSchema } from "@/lib/validation";
import { readLessonContent, writeLessonContent } from "@/utils/lesson-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id]/content ────────────────────────────────────────────
// Reading body (block JSON) from R2, GATED: drafts are owner/admin only, and a
// locked module (password/schedule) returns 403 — owners/admins bypass gating.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const gate = await getLessonGate(id, ctx.user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked) return jsonError(403, "This module is locked");

    const content = await readLessonContent(gate.courseId, id);
    return jsonOk({ content });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/content");
  }
}

// ─── PUT /api/lessons/[id]/content ────────────────────────────────────────────
// Owner/admin only. Stores the block JSON in R2.
async function PUT$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "lesson", { courseId: ctx.courseId });
    const { content } = lessonContentSchema.parse(await req.json());

    await writeLessonContent(ctx.courseId, id, content);
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "PUT /api/lessons/[id]/content");
  }
}

export const GET = withTenant(GET$route);
export const PUT = withTenant(PUT$route);
