import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { lessonUpdateSchema } from "@/lib/validation";
import { deleteLessonContent } from "@/utils/lesson-content";
import { deleteBunnyVideo } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id] ────────────────────────────────────────────────────
// Lesson metadata (not the reading body — see /content). Drafts: owner/admin
// only. videoUrl/audioUrl are withheld when the module is locked for a non-owner.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const gate = await getLessonGate(id, ctx.user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");

    const lesson = await getTenantDb().lesson.findUnique({ where: { id } });
    if (!lesson) return jsonError(404, "Lesson not found");

    return jsonOk({
      ...lesson,
      videoUrl: gate.lock.locked ? null : lesson.videoUrl,
      audioUrl: gate.lock.locked ? null : lesson.audioUrl,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]");
  }
}

// ─── PATCH /api/lessons/[id] ──────────────────────────────────────────────────
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "lesson", { courseId: ctx.courseId });
    const rawBody = (await req.json()) as Record<string, unknown>;
    const data = lessonUpdateSchema.parse(rawBody);

    // A required quiz forces completionEnforced=true (D-143): refuse to lower
    // it here while the quiz stays required, mirroring the quiz PUT clamp.
    if (data.completionEnforced === false) {
      const quiz = await getTenantDb().quiz.findUnique({
        where: { lessonId: id },
        select: { required: true },
      });
      if (quiz?.required) {
        return jsonError(400, "Completion is enforced while the lesson's quiz is required");
      }
    }

    // Read the current Bunny video id so we can clean it up if this PATCH
    // replaces it with a new upload. Only touched when the body actually carries
    // `bunnyVideoId` — a title-only PATCH must never delete the video (D-193).
    //
    // A PATCH that switches the lesson *away* from VIDEO is never a replace
    // either: the upload stays on Bunny (and attached to the row) so switching
    // back restores it, and it stays listable in the reuse library (D-199).
    // Checked against the raw body, not `data`: the schema's `type` field
    // carries `.default("READING")`, so `.partial()` still fills it in even
    // when the caller omitted the key — `data.type` is never `undefined`.
    const leavingVideo = "type" in rawBody && data.type !== "VIDEO";
    const existing =
      data.bunnyVideoId !== undefined && !leavingVideo
        ? await getTenantDb().lesson.findUnique({ where: { id }, select: { bunnyVideoId: true } })
        : null;

    const updated = await getTenantDb().lesson.update({ where: { id }, data });

    if (existing?.bunnyVideoId && existing.bunnyVideoId !== data.bunnyVideoId) {
      // A video can be reused across lessons (D-193 reuse); only clean it up
      // from Bunny when no other lesson still references it.
      const stillUsed = await getTenantDb().lesson.count({
        where: { bunnyVideoId: existing.bunnyVideoId, id: { not: id } },
      });
      if (stillUsed === 0) {
        // Best-effort: a Bunny failure must not fail the lesson update.
        try {
          await deleteBunnyVideo(existing.bunnyVideoId);
        } catch (err) {
          console.error("[PATCH /api/lessons/[id]] Bunny cleanup (replace) failed:", err);
        }
      }
    }
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/lessons/[id]");
  }
}

// ─── DELETE /api/lessons/[id] ─────────────────────────────────────────────────
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "delete", "lesson", { courseId: ctx.courseId });

    // Grab the Bunny video id before deleting the row so uploaded video isn't
    // orphaned (billable storage) once the lesson is gone (D-193).
    const lesson = await getTenantDb().lesson.findUnique({
      where: { id },
      select: { bunnyVideoId: true },
    });
    await getTenantDb().lesson.delete({ where: { id } });

    let fileDeleted = true;
    try {
      await deleteLessonContent(ctx.courseId, id);
    } catch (err) {
      fileDeleted = false;
      console.error("[DELETE /api/lessons/[id]] R2 delete failed:", err);
    }
    if (lesson?.bunnyVideoId) {
      // A video can be reused across lessons (D-193 reuse); only clean it up
      // from Bunny when no other lesson still references it.
      const stillUsed = await getTenantDb().lesson.count({
        where: { bunnyVideoId: lesson.bunnyVideoId, id: { not: id } },
      });
      if (stillUsed === 0) {
        // Best-effort: a Bunny failure must not block deleting the lesson.
        try {
          await deleteBunnyVideo(lesson.bunnyVideoId);
        } catch (err) {
          console.error("[DELETE /api/lessons/[id]] Bunny cleanup failed:", err);
        }
      }
    }
    return jsonOk({ id, fileDeleted });
  } catch (error) {
    return handleApiError(error, "DELETE /api/lessons/[id]");
  }
}

export const GET = withTenant(GET$route);
export const PATCH = withTenant(PATCH$route);
export const DELETE = withTenant(DELETE$route);
