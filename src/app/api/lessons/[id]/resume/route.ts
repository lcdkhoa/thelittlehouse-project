import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/resume ────────────────────────────────────────────
// Move the learner's resume pointer to this lesson when they open it. Lightweight
// "last session" tracking: it only updates Enrollment.lastLessonId (auto-enrolling
// like the progress route), without creating/changing LessonProgress. Locked or
// unviewable lessons are rejected; owners/admins browse untracked.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: lessonId } = await params;
    const user = await requireAuth(req);

    const gate = await getLessonGate(lessonId, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked) return jsonError(403, "This module is locked");
    // Don't enroll/track owners or admins viewing their own course as learners.
    if (gate.isOwnerOrAdmin) return jsonOk({ tracked: false });

    await prisma.enrollment.upsert({
      where: { userId_courseId: { userId: user.id, courseId: gate.courseId } },
      update: { lastLessonId: lessonId },
      create: { userId: user.id, courseId: gate.courseId, lastLessonId: lessonId },
      select: { id: true },
    });
    return jsonOk({ tracked: true });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/resume");
  }
}
