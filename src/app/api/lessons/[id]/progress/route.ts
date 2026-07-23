import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { checkAndIssueCert } from "@/lib/cert-service";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { lessonProgressSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/progress ──────────────────────────────────────────
// Record progress for the current user. Auto-enrolls and updates the resume
// pointer. A locked module's lessons cannot be progressed (server-enforced).
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id: lessonId } = await params;
    const user = await requireAuth(req);
    // Teachers author, they don't learn (D-150). Owner preview never posts here
    // (LessonActions keeps preview completion local).
    assertLearner(user);

    const gate = await getLessonGate(lessonId, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked) return jsonError(403, "This module is locked");

    const { status, score } = lessonProgressSchema.parse(await req.json());

    // QUIZ lessons are graded server-side in `quiz/submit`. A client must never
    // be able to self-declare a passing/completed state here — doing so would
    // bypass the grader, passingScore, quiz_retries cap, and (via
    // checkAndIssueCert) mint a certificate without answering anything.
    if (gate.type === "QUIZ" && status === "COMPLETED") {
      return jsonError(400, "Quiz completion is recorded by submitting the quiz");
    }
    // Never trust a client-supplied score outside the quiz grader.
    const safeScore = gate.type === "QUIZ" ? undefined : (score ?? undefined);
    const completedAt = status === "COMPLETED" ? new Date() : null;

    const progress = await getTenantDb().$transaction(async (tx) => {
      // Progress requires an EXISTING enrollment (D-151): auto-creating one here
      // used to bypass the capacity cap and silently re-enroll after unenroll.
      // updateMany doubles as the existence check and moves the resume pointer.
      const { count } = await tx.enrollment.updateMany({
        where: { userId: user.id, courseId: gate.courseId },
        data: { lastLessonId: lessonId },
      });
      if (count === 0) throw new AuthError(403, "Enroll in this course to track progress");
      return tx.lessonProgress.upsert({
        where: { userId_lessonId: { userId: user.id, lessonId } },
        update: { status, score: safeScore, completedAt },
        create: { userId: user.id, lessonId, status, score: safeScore, completedAt },
        select: { lessonId: true, status: true, score: true, completedAt: true },
      });
    });

    // Trigger certificate generation if the course is now 100% complete.
    if (status === "COMPLETED") {
      await checkAndIssueCert(user.id, gate.courseId);
    }

    return jsonOk(progress);
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/progress");
  }
}

export const POST = withTenant(POST$route);
