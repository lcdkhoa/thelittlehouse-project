import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { checkAndIssueCert } from "@/lib/cert-service";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";
import { lessonProgressSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/progress ──────────────────────────────────────────
// Record progress for the current user. Auto-enrolls and updates the resume
// pointer. A locked module's lessons cannot be progressed (server-enforced).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: lessonId } = await params;
    const user = await requireAuth(req);
    // Teachers author, they don't learn (D-150). Owner preview never posts here
    // (LessonPane keeps preview completion local).
    assertLearner(user);

    const gate = await getLessonGate(lessonId, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked) return jsonError(403, "This module is locked");

    // `score` in the schema stays for backward compatibility but is ignored:
    // only the quiz grader may write it. The player reads LessonProgress.score
    // as "checkpoint quiz passed", so a forged value would unlock the video too.
    const { status } = lessonProgressSchema.parse(await req.json());

    // QUIZ lessons are graded server-side in `quiz/submit`. A client must never
    // be able to self-declare a passing/completed state here — doing so would
    // bypass the grader, passingScore, quiz_retries cap, and (via
    // checkAndIssueCert) mint a certificate without answering anything.
    if (gate.type === "QUIZ" && status === "COMPLETED") {
      return jsonError(400, "Quiz completion is recorded by submitting the quiz");
    }
    // Never trust a client-supplied score: Prisma leaves it untouched.
    const safeScore: number | undefined = undefined;
    const completedAt = status === "COMPLETED" ? new Date() : null;

    // Completion is a server-enforced rule (H2 / D-464): verify the lesson's
    // own requirements before recording COMPLETED and minting a certificate.
    if (status === "COMPLETED" && gate.type !== "QUIZ") {
      const lesson = await prisma.lesson.findUnique({
        where: { id: lessonId },
        select: {
          completionEnforced: true,
          quiz: { select: { required: true, passingScore: true } },
          assignment: { select: { id: true } },
        },
      });

      // A teacher may switch enforcement off for this lesson.
      if (lesson?.completionEnforced !== false) {
        if (gate.type === "ASSIGNMENT") {
          // Any submission row (SUBMITTED / RETURNED / GRADED) counts as done.
          const assignmentId = lesson?.assignment?.id ?? null;
          const submission = assignmentId
            ? await prisma.submission.findUnique({
                where: {
                  assignmentId_userId: { assignmentId, userId: user.id },
                },
                select: { id: true },
              })
            : null;
          if (!submission) throw new DomainError("SUBMIT_REQUIRED", 400);
        } else if (gate.type === "VIDEO" || gate.type === "AUDIO") {
          // Checkpoint quizzes create no QuizAttempt rows: the grader stores
          // the pass as LessonProgress.score — our source of truth.
          const quiz = lesson?.quiz;
          if (quiz && quiz.required === true) {
            const row = await prisma.lessonProgress.findUnique({
              where: { userId_lessonId: { userId: user.id, lessonId } },
              select: { score: true },
            });
            if ((row?.score ?? -1) < quiz.passingScore) {
              throw new DomainError("QUIZ_PASS_REQUIRED", 400);
            }
          }
        }
      }
      // WATCH_END / MIN_TIME / SCROLL_END stay client-trusted on purpose:
      // measuring real watch time / scroll needs a heartbeat, out of scope
      // (H2, D-464).
    }

    const progress = await prisma.$transaction(async (tx) => {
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
    return handleApiError(error, "POST /api/lessons/[id]/progress", req);
  }
}
