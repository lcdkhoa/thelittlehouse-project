import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { prisma } from "@/lib/prisma";
import { adminResetProgressSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/admin/courses/[id]/reset-progress ──────────────────────────────
// Wipe LessonProgress rows for a course. Enrollment is preserved (progress-only
// reset). Scope by `userId` (one learner vs everyone) and `lessonId` (one lesson
// vs the whole course). Admin-only, audited.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const admin = await requireAdmin(req);
    const { userId, lessonId } = adminResetProgressSchema.parse(await req.json().catch(() => ({})));

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) return jsonError(404, "Course not found");

    // A scoped lesson must belong to this course (prevents cross-course resets).
    if (lessonId) {
      const lesson = await prisma.lesson.findFirst({
        where: { id: lessonId, module: { courseId } },
        select: { id: true },
      });
      if (!lesson) return jsonError(404, "Lesson not found in this course");
    }

    const { count } = await prisma.lessonProgress.deleteMany({
      where: {
        ...(userId ? { userId } : {}),
        ...(lessonId ? { lessonId } : { lesson: { module: { courseId } } }),
      },
    });

    const targetEmail = userId
      ? ((await prisma.user.findUnique({ where: { id: userId }, select: { email: true } }))
          ?.email ?? null)
      : null;

    await logAdminAction({
      actor: admin,
      action: "course.progress.reset",
      resource: "course",
      targetId: userId ?? null,
      targetLabel: targetEmail,
      detail: { courseId, lessonId: lessonId ?? null, deleted: count },
    });

    return jsonOk({ deleted: count });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/courses/[id]/reset-progress", req);
  }
}
