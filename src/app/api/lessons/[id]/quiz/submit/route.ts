import type { NextRequest } from "next/server";
import { Prisma, type ProgressStatus } from "@prisma/client";
import { DomainError, handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { checkAndIssueCert } from "@/lib/cert-service";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { gradeQuestion } from "@/lib/quiz-grade";
import { redactAnswerKey } from "@/lib/quiz-redact";
import { buildQuestionResults } from "@/lib/quiz-question-results";
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import { readQuestionTranscript, resolveTranscript } from "@/lib/audio-transcript";
import { isAttemptOverdue, isExamQuiz, parseServed } from "@/lib/quiz-exam";
import { getProctorPolicy } from "@/lib/proctor-config";
import { summarizeIntegrity, type ProctorReport } from "@/lib/quiz-proctor";
import { RateLimitError } from "@/lib/rate-limit";
import { quizSubmitSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/submit ───────────────────────────────────────
// Server-side grading. Records LessonProgress (COMPLETED iff score ≥ passingScore)
// and auto-enrolls. Returns the score + per-question feedback: for QUIZ lessons,
// correct answers and explanations are revealed here only when review is allowed
// (passed, lesson already completed, or optional lesson); VIDEO/AUDIO checkpoints
// always reveal.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    // Mô phỏng học sinh chặt (D-349): khoá module phải chặn được cả đường chấm
    // bài, nếu không giáo viên vẫn nộp được đề của module lẽ ra đang khoá.
    const simulate = req.nextUrl?.searchParams?.get("simulate") === "1";
    const preview = req.nextUrl?.searchParams?.get("preview") === "1";

    const gate = await getLessonGate(id, user, { simulate });
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");

    if (gate.lock.locked && !(gate.isOwnerOrAdmin && !simulate)) {
      return jsonError(403, "This module is locked");
    }

    const {
      answers,
      attemptId,
      integrity,
      questionTimes,
      durationSeconds,
      servedQuestionIds,
      retakeReflection,
    } = quizSubmitSchema.parse(await req.json());

    const quiz = await prisma.quiz.findUnique({
      where: { lessonId: id },
      include: {
        lesson: { select: { type: true, optional: true } },
        questions: {
          orderBy: { sortOrder: "asc" },
          include: { options: { orderBy: { sortOrder: "asc" } } },
        },
      },
    });
    if (!quiz) return jsonError(404, "Quiz not found");

    // Exam attempts (timed/pooled/shuffled) grade against the served snapshot the
    // learner started with — never the live question list. Load the pending
    // attempt and restrict grading to its served question set.
    const exam = isExamQuiz(quiz);
    // Ephemeral grading (no persistence): only owner/admin preview or simulate (D-227, D-349).
    const ephemeral = (preview || simulate) && gate.isOwnerOrAdmin;
    let pendingAttempt: { id: string; startedAt: Date | null; servedQuestions: unknown } | null =
      null;
    let gradableQuestions = quiz.questions;
    if (exam && !ephemeral) {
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

      // ── Hạn giờ: chốt Ở SERVER (H2, audit 2026-08-05) ──
      // Đồng hồ đếm ngược chỉ sống ở client (QuizTimerContext), nên trước đây một
      // lượt nộp muộn hàng giờ vẫn được chấm như thường. `startedAt` là mốc SERVER
      // ghi lúc /start, không giả được từ client.
      //
      // Semantics = Moodle `autoabandon`: đóng attempt lại thành 0 điểm để nó
      // không nộp lại được (và hiện ra trong sổ điểm với durationSeconds tố giác),
      // rồi trả 409. KHÔNG ghi LessonProgress, KHÔNG phát chứng chỉ.
      if (isAttemptOverdue(pendingAttempt.startedAt, quiz.timeLimitSeconds, new Date())) {
        await prisma.quizAttempt.updateMany({
          where: { id: pendingAttempt.id, score: null },
          data: {
            score: 0,
            passed: false,
            durationSeconds: pendingAttempt.startedAt
              ? Math.round((Date.now() - pendingAttempt.startedAt.getTime()) / 1000)
              : null,
          },
        });
        throw new DomainError("QUIZ_TIME_EXPIRED", 409);
      }
    } else if (exam && ephemeral && servedQuestionIds && servedQuestionIds.length > 0) {
      // Preview/simulate of a pooled/shuffled exam (D-227, D-349): there is no persisted attempt to
      // read the served set from, so grade only the questions the client was served
      // (echoed back here) — else the unserved questions count as wrong.
      const servedIds = new Set(servedQuestionIds);
      gradableQuestions = quiz.questions.filter((q) => servedIds.has(q.id));
    }

    // Per-question grading is shared with the in-video checkpoint route
    // (/quiz/check) so every question type grades identically on both paths.
    // File-level transcripts for the audio prompts in the graded set (D-251).
    const assetTranscripts = await loadAssetTranscripts(
      gradableQuestions.filter((q) => q.mediaKind === "AUDIO").map((q) => q.mediaUrl),
    );

    let totalPoints = 0;
    let earned = 0;
    const results = gradableQuestions.map((q) => {
      totalPoints += q.points;
      const grade = gradeQuestion(q, answers);
      earned += grade.earned;
      // Submitting IS the reveal moment, so no reveal check is needed here — this is
      // the same channel `explanation` uses. Grafted on in the route rather than
      // inside gradeQuestion, which stays a pure grading lib.
      if (q.mediaKind !== "AUDIO") return grade;
      return {
        ...grade,
        audioTranscript: resolveTranscript(
          readQuestionTranscript(q.data),
          assetTranscripts.get(q.mediaUrl ?? ""),
        ),
      };
    });

    const score = totalPoints > 0 ? Math.round((earned / totalPoints) * 100) : 0;
    const passed = score >= quiz.passingScore;

    // Persisted status is decided inside the transaction from the best existing
    // result (D-466) — the attempt's own score/passed still drive the response.
    let persistedStatus: ProgressStatus = passed ? "COMPLETED" : "IN_PROGRESS";

    // Ephemeral (owner/admin testing via preview/simulate): grade and return
    // feedback, but do not persist progress/enrollment. Non-owners can't preview.
    const isQuiz = quiz.lesson.type === "QUIZ";
    if (ephemeral) {
      const reviewAllowed = !isQuiz || passed || quiz.lesson.optional;
      return jsonOk({
        score,
        passed,
        passingScore: quiz.passingScore,
        earned,
        totalPoints,
        results: reviewAllowed ? results : redactAnswerKey(results),
        // Echo the client-measured time-taken (no persisted attempt to compute it
        // from) so the preview completed card matches the learner's (D-227).
        durationSeconds: durationSeconds ?? null,
      });
    }

    // Everything below PERSISTS progress/attempts — teachers author, they don't
    // learn (D-150).
    assertLearner(user);

    // Quiz lessons (not VIDEO checkpoint questions) are capped by the TEACHER's
    // per-quiz `maxAttempts` (D-226) — a course-management setting, not a paid gate.
    // null = unlimited. Over the cap → a plain 429 (no upsell). For EXAM quizzes the
    // attempt was already created + capped at /quiz/start, so we finalize that
    // pending row instead of creating (and re-capping) one here.
    const legacyQuiz = isQuiz && !exam;
    const attemptCap = quiz.maxAttempts; // null = unlimited
    if (legacyQuiz && attemptCap != null) {
      const used = await prisma.quizAttempt.count({ where: { userId: user.id, lessonId: id } });
      if (used >= attemptCap) throw new RateLimitError("Quiz attempt limit reached");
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

    // Time-taken shown on the completed card (D-225). For exam attempts the server
    // is the source of truth (start → now, computed from the trusted `startedAt`);
    // legacy single-shot attempts have no server start row, so the client measures
    // and sends it. null when neither is available (e.g. a VIDEO checkpoint).
    const attemptDurationSeconds: number | null =
      exam && pendingAttempt?.startedAt
        ? Math.round((Date.now() - pendingAttempt.startedAt.getTime()) / 1000)
        : (durationSeconds ?? null);

    // Snapshot per-question results (spec 2026-11-24 §6.4): computed ONCE, here at
    // submit, because every quiz save deletes/re-creates the question rows with new
    // ids — re-grading the stored `answers` later could no longer resolve ids → text.
    const questionResultsData = buildQuestionResults(
      gradableQuestions,
      answers,
    ) as unknown as Prisma.InputJsonValue;
    // Retake reflection survives only when the teacher asked for it AND this is not
    // the first graded attempt (counted inside the transaction, before the write).
    const reflectionText = retakeReflection?.trim() || null;

    await prisma.$transaction(
      async (tx) => {
        // Re-check the attempt cap inside the tx so two parallel submissions
        // can't both clear the pre-check above and exceed maxAttempts.
        if (legacyQuiz && attemptCap != null) {
          const used = await tx.quizAttempt.count({ where: { userId: user.id, lessonId: id } });
          if (used >= attemptCap) throw new RateLimitError("Quiz attempt limit reached");
        }
        // Submitting requires an EXISTING enrollment (D-151): auto-creating one
        // here used to bypass the capacity cap and re-enroll after unenroll.
        const { count } = await tx.enrollment.updateMany({
          where: { userId: user.id, courseId: gate.courseId },
          data: { lastLessonId: id },
        });
        if (count === 0) throw new AuthError(403, "Enroll in this course to take the quiz");
        // Keep the best result across retakes (D-466): a later attempt can
        // never lower the stored score, un-complete the lesson, or move
        // completedAt.
        const existingProgress = await tx.lessonProgress.findUnique({
          where: { userId_lessonId: { userId: user.id, lessonId: id } },
          select: { status: true, score: true, completedAt: true },
        });
        const persistedScore = Math.max(existingProgress?.score ?? -Infinity, score);
        // A QUIZ lesson is completed by passing it. A VIDEO lesson is completed by
        // watching (via /progress) — its checkpoint quiz only gates that, so passing
        // it never raises the VIDEO status (D-466).
        persistedStatus =
          existingProgress?.status === "COMPLETED" || (isQuiz && passed)
            ? "COMPLETED"
            : "IN_PROGRESS";
        const persistedCompletedAt =
          existingProgress?.completedAt ?? (persistedStatus === "COMPLETED" ? new Date() : null);
        await tx.lessonProgress.upsert({
          where: { userId_lessonId: { userId: user.id, lessonId: id } },
          update: {
            status: persistedStatus,
            score: persistedScore,
            completedAt: persistedCompletedAt,
          },
          create: {
            userId: user.id,
            lessonId: id,
            status: persistedStatus,
            score: persistedScore,
            completedAt: persistedCompletedAt,
          },
        });
        // Persist the submitted answers so a completed QUIZ lesson can be reopened
        // for per-question review (D-220), plus the id-independent per-question
        // snapshot and the optional retake reflection (spec 2026-11-24 §6.4).
        // The reflection count runs BEFORE this attempt is written, and a pending
        // exam attempt carries `score: null` so it never counts itself.
        const priorGradedAttempts =
          quiz.askRetakeReflection && reflectionText
            ? await tx.quizAttempt.count({
                where: { userId: user.id, lessonId: id, score: { not: null } },
              })
            : 0;
        const storedReflection =
          quiz.askRetakeReflection && priorGradedAttempts > 0 ? reflectionText : null;
        const answersData = answers as unknown as Prisma.InputJsonValue;
        if (exam && pendingAttempt) {
          // Finalize the pending exam attempt (created at start). Guard on score
          // still null so a double-submit can't overwrite a graded attempt.
          await tx.quizAttempt.updateMany({
            where: { id: pendingAttempt.id, score: null },
            data: {
              score,
              passed,
              answers: answersData,
              questionResults: questionResultsData,
              retakeReflection: storedReflection,
              durationSeconds: attemptDurationSeconds,
              ...proctorData,
            },
          });
        } else if (isQuiz) {
          await tx.quizAttempt.create({
            data: {
              userId: user.id,
              lessonId: id,
              score,
              passed,
              answers: answersData,
              questionResults: questionResultsData,
              retakeReflection: storedReflection,
              durationSeconds: attemptDurationSeconds,
              ...proctorData,
            },
          });
        }
      },
      { isolationLevel: "Serializable" },
    );

    // Trigger certificate generation if the lesson is now complete.
    if (persistedStatus === "COMPLETED") {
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
          ctaUrl: `/teach/classroom/${gate.courseId}/gradebook`,
          icon: "WarningAmber",
          data: { courseId: gate.courseId, lessonId: id, userId: user.id },
        });
      } catch {
        // swallowed — see above
      }
    }

    const reviewAllowed =
      !isQuiz || passed || persistedStatus === "COMPLETED" || quiz.lesson.optional;

    return jsonOk({
      score,
      passed,
      passingScore: quiz.passingScore,
      earned,
      totalPoints,
      results: reviewAllowed ? results : redactAnswerKey(results),
      durationSeconds: attemptDurationSeconds,
      // The client keeps "Next lesson" and review available after a failed
      // retake of an already completed lesson (D-466).
      lessonCompleted: persistedStatus === "COMPLETED",
    });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/submit", req);
  }
}
