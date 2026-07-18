import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { getLimit } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { prisma } from "@/lib/prisma";
import { getProctorPolicy } from "@/lib/proctor-config";
import { RateLimitError } from "@/lib/rate-limit";
import { stripChart, type ChartData } from "@/lib/chart-question";
import { stripClassification, type ClassificationData } from "@/lib/classification-question";
import { stripGroup, type GroupData } from "@/lib/group-question";
import { containsMath } from "@/lib/math-answer";
import { drawServed, isExamQuiz, type ServedEntry } from "@/lib/quiz-exam";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/start ────────────────────────────────────────
// Begin a timed/pooled/shuffled quiz attempt. Draws the per-attempt served
// question set, creates a PENDING QuizAttempt (score null until submit), and
// returns the sanitized served questions (answer key stripped) in served order.
// The attempt-count gate (quiz_retries) is enforced HERE for exam quizzes, so
// starting consumes an attempt (prevents re-rolling the pool for free).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    // Teachers author, they don't learn (D-150). Owner preview never starts an
    // exam attempt (QuizRunner keeps preview on the full-question path).
    assertLearner(user);
    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const quiz = await prisma.quiz.findUnique({
      where: { lessonId: id },
      include: {
        questions: {
          orderBy: { sortOrder: "asc" },
          include: { options: { orderBy: { sortOrder: "asc" } } },
        },
      },
    });
    if (!quiz) return jsonError(404, "Quiz not found");
    if (!isExamQuiz(quiz)) return jsonError(400, "This quiz has no exam settings");

    const served = drawServed(quiz.questions, quiz);

    // Starting requires an EXISTING enrollment (D-151) — an attempt is consumed
    // here, and submit enforces the same rule.
    const enrolled = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId: gate.courseId } },
      select: { id: true },
    });
    if (!enrolled) throw new AuthError(403, "Enroll in this course to take the quiz");

    // Attempt-count gate + atomic create (Serializable): starting consumes an attempt.
    const attempt = await prisma.$transaction(
      async (tx) => {
        const limit = await getLimit(req, FEATURES.QUIZ_RETRIES);
        const used = await tx.quizAttempt.count({ where: { userId: user.id, lessonId: id } });
        if (used >= limit) throw new RateLimitError("Quiz attempt limit reached");
        return tx.quizAttempt.create({
          data: {
            userId: user.id,
            lessonId: id,
            score: null,
            passed: null,
            servedQuestions: served as unknown as Prisma.InputJsonValue,
            startedAt: new Date(),
          },
          select: { id: true, startedAt: true },
        });
      },
      { isolationLevel: "Serializable" },
    );

    const byId = new Map(quiz.questions.map((q) => [q.id, q]));
    const questions = served.map((s: ServedEntry) => {
      const q = byId.get(s.questionId)!;
      // Carry the prompt's own quiz_media (D-140) alongside id/prompt/type/points.
      // Omitting it dropped the question image in a real (exam) attempt while the
      // teacher preview — which spreads the full record via GET — still showed it.
      const base = {
        id: q.id,
        prompt: q.prompt,
        type: q.type,
        points: q.points,
        ...(q.mediaUrl ? { mediaUrl: q.mediaUrl, mediaKind: q.mediaKind ?? null } : {}),
      };
      if (q.type === "FILL_BLANK") {
        const d = (q.data ?? {}) as { blanks?: { accept: string[] }[] };
        const blanks = d.blanks ?? [];
        return {
          ...base,
          options: [],
          // Mirror the non-exam GET stripper: a blank whose answer key carries
          // math must be flagged so the learner gets a math input, not a plain
          // text field (D-183/186). Reveals the answer's *shape*, never content.
          data: {
            blankCount: blanks.length,
            mathBlanks: blanks.map((b) => b.accept.some(containsMath)),
          },
        };
      }
      if (q.type === "MATCHING") {
        type PairMedia = { url: string; kind: "IMAGE" | "VIDEO" } | null;
        const d = (q.data ?? {}) as {
          pairs?: { left: string; right: string; leftMedia?: PairMedia; rightMedia?: PairMedia }[];
        };
        const pairs = d.pairs ?? [];
        // Carry the quiz_media attachments (D-140) — the client re-shuffles the
        // right column, so serving in authored order is fine, but dropping the
        // media made image/video matching questions unanswerable in an exam.
        return {
          ...base,
          options: [],
          data: {
            lefts: pairs.map((p) => p.left),
            leftsMedia: pairs.map((p) => p.leftMedia ?? null),
            rights: pairs.map((p) => p.right),
            rightsMedia: pairs.map((p) => p.rightMedia ?? null),
          },
        };
      }
      if (q.type === "CHART") {
        const d = (q.data ?? {}) as { chart?: ChartData };
        return { ...base, options: [], data: d.chart ? { chart: stripChart(d.chart) } : null };
      }
      if (q.type === "CLASSIFICATION") {
        const d = (q.data ?? {}) as { classification?: ClassificationData };
        return {
          ...base,
          options: [],
          data: d.classification ? { classification: stripClassification(d.classification) } : null,
        };
      }
      if (q.type === "GROUP") {
        const d = (q.data ?? {}) as { group?: GroupData };
        return { ...base, options: [], data: d.group ? { group: stripGroup(d.group) } : null };
      }
      // Choice types: options in served order, answer key stripped. Keep any
      // quiz_media attachment (D-140) — dropping it made image/video answer
      // options invisible (unanswerable) inside a timed exam.
      const opts = s.optionIds
        .map((oid) => q.options.find((o) => o.id === oid))
        .filter((o): o is (typeof q.options)[number] => !!o)
        .map((o) => ({
          id: o.id,
          text: o.text,
          ...(o.mediaUrl ? { mediaUrl: o.mediaUrl, mediaKind: o.mediaKind ?? null } : {}),
        }));
      return { ...base, options: opts, data: null };
    });

    return jsonOk({
      attemptId: attempt.id,
      startedAt: attempt.startedAt,
      timeLimitSeconds: quiz.timeLimitSeconds,
      passingScore: quiz.passingScore,
      questions,
      // Proctoring policy (D-182). null = this course is not proctored.
      proctor: await getProctorPolicy(gate.courseId),
    });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/start");
  }
}
