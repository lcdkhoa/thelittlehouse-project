import type { NextRequest } from "next/server";
import type { ProgressStatus } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { checkAndIssueCert } from "@/lib/cert-service";
import { prisma } from "@/lib/prisma";
import { quizSubmitSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/submit ───────────────────────────────────────
// Server-side grading. Records LessonProgress (COMPLETED iff score ≥ passingScore)
// and auto-enrolls. Returns the score + per-question feedback (correct answers +
// explanations are only revealed here, after submission).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const gate = await getLessonGate(id, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const { answers } = quizSubmitSchema.parse(await req.json());

    const quiz = await prisma.quiz.findUnique({
      where: { lessonId: id },
      include: {
        lesson: { select: { type: true } },
        questions: { include: { options: true } },
      },
    });
    if (!quiz) return jsonError(404, "Quiz not found");

    let totalPoints = 0;
    let earned = 0;
    const results = quiz.questions.map((q) => {
      totalPoints += q.points;
      const correctIds = q.options
        .filter((o) => o.isCorrect)
        .map((o) => o.id)
        .sort();
      const selected = [...(answers[q.id] ?? [])].sort();
      const correct =
        correctIds.length === selected.length && correctIds.every((cid, i) => cid === selected[i]);
      if (correct) earned += q.points;
      return {
        questionId: q.id,
        correct,
        correctOptionIds: correctIds,
        explanation: q.explanation,
      };
    });

    const score = totalPoints > 0 ? Math.round((earned / totalPoints) * 100) : 0;
    const passed = score >= quiz.passingScore;

    let status: ProgressStatus = passed ? "COMPLETED" : "IN_PROGRESS";
    if (quiz.lesson.type === "VIDEO") {
      const existingProgress = await prisma.lessonProgress.findUnique({
        where: { userId_lessonId: { userId: user.id, lessonId: id } },
        select: { status: true },
      });
      status = (existingProgress?.status === "COMPLETED" ? "COMPLETED" : "IN_PROGRESS") as ProgressStatus;
    }

    const completedAt = status === "COMPLETED" ? new Date() : null;

    // Preview (owner/admin testing via the "Xem trước" button): grade and return
    // feedback, but do not persist progress/enrollment. Non-owners can't preview.
    const preview = req.nextUrl.searchParams.get("preview") === "1" && gate.isOwnerOrAdmin;
    if (preview) {
      return jsonOk({ score, passed, passingScore: quiz.passingScore, earned, totalPoints, results });
    }

    await prisma.$transaction([
      prisma.lessonProgress.upsert({
        where: { userId_lessonId: { userId: user.id, lessonId: id } },
        update: { status, score, completedAt },
        create: { userId: user.id, lessonId: id, status, score, completedAt },
      }),
      prisma.enrollment.upsert({
        where: { userId_courseId: { userId: user.id, courseId: gate.courseId } },
        update: { lastLessonId: id },
        create: { userId: user.id, courseId: gate.courseId, lastLessonId: id },
      }),
    ]);

    // Trigger certificate generation if the lesson is now complete.
    if (status === "COMPLETED") {
      await checkAndIssueCert(user.id, gate.courseId);
    }

    return jsonOk({ score, passed, passingScore: quiz.passingScore, earned, totalPoints, results });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/submit");
  }
}
