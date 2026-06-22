import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { lessonUpdateSchema } from "@/lib/validation";
import { deleteLessonContent } from "@/utils/lesson-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id] ────────────────────────────────────────────────────
// Lesson metadata (not the reading body — see /content). Drafts: owner/admin
// only. videoUrl is withheld when the module is locked for a non-owner.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const gate = await getLessonGate(id, ctx.user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.published && !gate.isOwnerOrAdmin) return jsonError(404, "Lesson not found");

    const lesson = await prisma.lesson.findUnique({ where: { id } });
    if (!lesson) return jsonError(404, "Lesson not found");

    return jsonOk({ ...lesson, videoUrl: gate.lock.locked ? null : lesson.videoUrl });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]");
  }
}

// ─── PATCH /api/lessons/[id] ──────────────────────────────────────────────────
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "lesson", { ownerId: ctx.ownerId });
    const data = lessonUpdateSchema.parse(await req.json());

    const updated = await prisma.lesson.update({ where: { id }, data });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/lessons/[id]");
  }
}

// ─── DELETE /api/lessons/[id] ─────────────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "delete", "lesson", { ownerId: ctx.ownerId });
    await prisma.lesson.delete({ where: { id } });

    let fileDeleted = true;
    try {
      await deleteLessonContent(ctx.courseId, id);
    } catch (err) {
      fileDeleted = false;
      console.error("[DELETE /api/lessons/[id]] R2 delete failed:", err);
    }
    return jsonOk({ id, fileDeleted });
  } catch (error) {
    return handleApiError(error, "DELETE /api/lessons/[id]");
  }
}
