import type { NextRequest } from "next/server";
import { Prisma, type ProgressStatus } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { checkAndIssueCert } from "@/lib/cert-service";
import { getLimit, requireWithin } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { gradeChart, type ChartData } from "@/lib/chart-question";
import { gradeClassification, type ClassificationData } from "@/lib/classification-question";
import { gradeGroup, groupAnswerKey, type GroupData } from "@/lib/group-question";
import { isExamQuiz, parseServed } from "@/lib/quiz-exam";
import { getProctorPolicy } from "@/lib/proctor-config";
import { summarizeIntegrity, type ProctorReport } from "@/lib/quiz-proctor";
import { RateLimitError } from "@/lib/rate-limit";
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

    const { answers, attemptId, integrity, questionTimes } = quizSubmitSchema.parse(
      await req.json(),
    );

    const quiz = await prisma.quiz.findUnique({
      where: { lessonId: id },
      include: {
        lesson: { select: { type: true } },
        questions: { include: { options: true } },
      },
    });
    if (!quiz) return jsonError(404, "Quiz not found");

    // Exam attempts (timed/pooled/shuffled) grade against the served snapshot the
    // learner started with — never the live question list. Load the pending
    // attempt and restrict grading to its served question set.
    const exam = isExamQuiz(quiz);
    const preview0 = req.nextUrl.searchParams.get("preview") === "1" && gate.isOwnerOrAdmin;
    let pendingAttempt: { id: string; startedAt: Date | null; servedQuestions: unknown } | null =
      null;
    let gradableQuestions = quiz.questions;
    if (exam && !preview0) {
      if (!attemptId) return jsonError(400, "Missing attemptId for a timed/pooled quiz");
      pendingAttempt = await prisma.quizAttempt.findFirst({
        where: { id: attemptId, userId: user.id, lessonId: id, score: null },
        select: { id: true, startedAt: true, servedQuestions: true },
      });
      if (!pendingAttempt) return jsonError(409, "No active attempt — start the quiz again");
      const servedIds = new Set(
        parseServed(pendingAttempt.servedQuestions).map((s) => s.questionId),
      );
      gradableQuestions = quiz.questions.filter((q) => servedIds.has(q.id));
    }

    let totalPoints = 0;
    let earned = 0;
    const norm = (s: string) => s.trim().toLowerCase();
    const results = gradableQuestions.map((q) => {
      totalPoints += q.points;
      const given = answers[q.id] ?? [];
      const data = (q.data ?? {}) as {
        blanks?: { accept: string[] }[];
        pairs?: { left: string; right: string }[];
        matchPartial?: boolean;
        chart?: ChartData;
        classification?: ClassificationData;
        group?: GroupData;
      };

      // Fill-in-the-blank: every blank must match one of its accepted answers
      // (case-insensitive, trimmed). All-or-nothing for the question's points.
      if (q.type === "FILL_BLANK") {
        const blanks = data.blanks ?? [];
        const correct =
          blanks.length > 0 &&
          blanks.every((b, i) => b.accept.some((x) => norm(x) === norm(given[i] ?? "")));
        const got = correct ? q.points : 0;
        earned += got;
        return {
          questionId: q.id,
          correct,
          earned: got,
          points: q.points,
          correctOptionIds: [] as string[],
          correctBlanks: blanks.map((b) => b.accept),
          explanation: q.explanation,
        };
      }

      // Matching: answer[i] is the chosen right for left/pair i. Teacher picks
      // partial (per-pair credit) or all-or-nothing.
      if (q.type === "MATCHING") {
        const pairs = data.pairs ?? [];
        const correctCount = pairs.filter((p, i) => norm(given[i] ?? "") === norm(p.right)).length;
        const allCorrect = pairs.length > 0 && correctCount === pairs.length;
        const got = data.matchPartial
          ? pairs.length
            ? (q.points * correctCount) / pairs.length
            : 0
          : allCorrect
            ? q.points
            : 0;
        earned += got;
        return {
          questionId: q.id,
          correct: allCorrect,
          earned: got,
          points: q.points,
          correctOptionIds: [] as string[],
          correctPairs: pairs,
          explanation: q.explanation,
        };
      }

      // Interactive chart (D-141): answers[qid][i] is a JSON-encoded part
      // {"label","values"}. Cell-based grading (values ± tolerance, labels by
      // content) lives in the pure helper; partial credit per the teacher config.
      if (q.type === "CHART" && data.chart) {
        const g = gradeChart(data.chart, given);
        const got = q.points * g.fraction;
        earned += got;
        return {
          questionId: q.id,
          correct: g.correct,
          earned: got,
          points: q.points,
          correctOptionIds: [] as string[],
          // Answer key for the review overlay (correct vs given).
          correctChart: {
            kind: data.chart.kind,
            series: data.chart.series,
            xLabels: data.chart.xLabels ?? null,
            tolerance: data.chart.tolerance ?? 2,
          },
          explanation: q.explanation,
        };
      }

      // Classification (D-175): answers[qid][i] is a JSON-encoded placement
      // {"card","cat"}. Card-based grading; partial credit per teacher config.
      if (q.type === "CLASSIFICATION" && data.classification) {
        const g = gradeClassification(data.classification, given);
        const got = q.points * g.fraction;
        earned += got;
        return {
          questionId: q.id,
          correct: g.correct,
          earned: got,
          points: q.points,
          correctOptionIds: [] as string[],
          // Answer key for the review overlay (each card's correct category).
          correctClassification: {
            categories: data.classification.categories,
            cards: data.classification.cards.map((c) => ({ id: c.id, categoryId: c.categoryId })),
          },
          explanation: q.explanation,
        };
      }

      // Group (D-175): a composite of heterogeneous children. Each child's answers
      // live under the composite wire key "<qid>::<childId>"; grade per-child and
      // sum. q.points was stored as Σ child points (see the PUT route), so the
      // top-of-loop `totalPoints += q.points` is already the group's total.
      if (q.type === "GROUP" && data.group) {
        const g = gradeGroup(data.group, (childId) => answers[groupAnswerKey(q.id, childId)] ?? []);
        earned += g.earned;
        return {
          questionId: q.id,
          correct: g.correct,
          earned: g.earned,
          points: q.points,
          correctOptionIds: [] as string[],
          group: { children: g.children },
          explanation: q.explanation,
        };
      }

      // Choice types: selected option ids must equal the correct set.
      const correctIds = q.options
        .filter((o) => o.isCorrect)
        .map((o) => o.id)
        .sort();
      const selected = [...given].sort();
      const correct =
        correctIds.length === selected.length && correctIds.every((cid, i) => cid === selected[i]);
      const got = correct ? q.points : 0;
      earned += got;
      return {
        questionId: q.id,
        correct,
        earned: got,
        points: q.points,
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
      status = (
        existingProgress?.status === "COMPLETED" ? "COMPLETED" : "IN_PROGRESS"
      ) as ProgressStatus;
    }

    const completedAt = status === "COMPLETED" ? new Date() : null;

    // Preview (owner/admin testing via the "Xem trước" button): grade and return
    // feedback, but do not persist progress/enrollment. Non-owners can't preview.
    if (preview0) {
      return jsonOk({
        score,
        passed,
        passingScore: quiz.passingScore,
        earned,
        totalPoints,
        results,
      });
    }

    // Past the preview return: everything below PERSISTS progress/attempts —
    // teachers author, they don't learn (D-150).
    assertLearner(user);

    // Quiz lessons (not VIDEO checkpoint questions) are capped per plan: a free
    // learner gets N submissions, premium more. Gate by the count of prior
    // recorded attempts; over the limit → FEATURE_LOCKED (upgrade modal). For EXAM
    // quizzes the attempt was already created + gated at /quiz/start, so we finalize
    // that pending row instead of creating (and re-gating) one here.
    const isQuiz = quiz.lesson.type === "QUIZ";
    const legacyQuiz = isQuiz && !exam;
    if (legacyQuiz) {
      const used = await prisma.quizAttempt.count({ where: { userId: user.id, lessonId: id } });
      await requireWithin(req, FEATURES.QUIZ_RETRIES, used);
    }

    // Proctoring (D-182). The report is only honoured when the course actually has
    // proctoring ON, so a hostile client can't fabricate one on a normal quiz. `risk`
    // is recomputed here — a client-sent value was already stripped by the schema.
    const policy = await getProctorPolicy(gate.courseId);
    let report: ProctorReport | null = null;
    if (policy && integrity) {
      const attemptMs = pendingAttempt?.startedAt
        ? Date.now() - pendingAttempt.startedAt.getTime()
        : null;
      report = {
        ...integrity,
        risk: summarizeIntegrity(integrity, {
          graceSeconds: policy.awayGraceSeconds,
          attemptMs,
        }),
      };
    }
    const proctorData = report
      ? {
          integrity: report as unknown as Prisma.InputJsonValue,
          ...(questionTimes ? { questionTimes: questionTimes as Prisma.InputJsonValue } : {}),
        }
      : {};

    await prisma.$transaction(
      async (tx) => {
        // Re-check the attempt cap inside the tx so two parallel submissions
        // can't both clear the pre-check above and exceed quiz_retries.
        if (legacyQuiz) {
          const limit = await getLimit(req, FEATURES.QUIZ_RETRIES);
          const used = await tx.quizAttempt.count({ where: { userId: user.id, lessonId: id } });
          if (used >= limit) throw new RateLimitError("Quiz attempt limit reached");
        }
        // Submitting requires an EXISTING enrollment (D-151): auto-creating one
        // here used to bypass the capacity cap and re-enroll after unenroll.
        const { count } = await tx.enrollment.updateMany({
          where: { userId: user.id, courseId: gate.courseId },
          data: { lastLessonId: id },
        });
        if (count === 0) throw new AuthError(403, "Enroll in this course to take the quiz");
        await tx.lessonProgress.upsert({
          where: { userId_lessonId: { userId: user.id, lessonId: id } },
          update: { status, score, completedAt },
          create: { userId: user.id, lessonId: id, status, score, completedAt },
        });
        if (exam && pendingAttempt) {
          // Finalize the pending exam attempt (created at start). Guard on score
          // still null so a double-submit can't overwrite a graded attempt.
          await tx.quizAttempt.updateMany({
            where: { id: pendingAttempt.id, score: null },
            data: { score, passed, ...proctorData },
          });
        } else if (isQuiz) {
          await tx.quizAttempt.create({
            data: { userId: user.id, lessonId: id, score, passed, ...proctorData },
          });
        }
      },
      { isolationLevel: "Serializable" },
    );

    // Trigger certificate generation if the lesson is now complete.
    if (status === "COMPLETED") {
      await checkAndIssueCert(user.id, gate.courseId);
    }

    // A high-risk attempt pings the course owner's bell (D-182). Best-effort and
    // OUTSIDE the transaction: a notification failure must never roll back a graded
    // attempt. Server-side copy is a Vietnamese literal, as elsewhere (cert-service).
    if (report?.risk === "high" && gate.ownerId) {
      try {
        await createTransactionalNotification({
          userId: gate.ownerId,
          title: "Bài kiểm tra có dấu hiệu bất thường",
          body: `${user.email} vừa nộp một bài kiểm tra với ${report.awayCount} lần rời màn hình và ${report.copyCount} lần sao chép.`,
          ctaUrl: `/teach/courses/${gate.courseId}/gradebook`,
          icon: "WarningAmber",
          data: { courseId: gate.courseId, lessonId: id, userId: user.id },
        });
      } catch {
        // swallowed — see above
      }
    }

    return jsonOk({ score, passed, passingScore: quiz.passingScore, earned, totalPoints, results });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/submit");
  }
}
