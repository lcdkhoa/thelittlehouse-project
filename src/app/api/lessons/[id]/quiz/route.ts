import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { getTenantDb } from "@/lib/tenant/db";
import { getProctorPolicy } from "@/lib/proctor-config";
import { gradeQuestion, type QuestionGrade } from "@/lib/quiz-grade";
import { isExamQuiz } from "@/lib/quiz-exam";
import { stripChart, type ChartData } from "@/lib/chart-question";
import { stripClassification, type ClassificationData } from "@/lib/classification-question";
import { groupPoints, stripGroup, type GroupData } from "@/lib/group-question";
import { containsMath } from "@/lib/math-answer";
import {
  questionsUseChart,
  questionsUseClassification,
  questionsUseGroup,
  questionsUseMedia,
  quizSchema,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id]/quiz ───────────────────────────────────────────────
// Owner/admin get the full quiz (incl. correct answers, for authoring). Students
// get it with `isCorrect` STRIPPED, and only when the module is unlocked.
// Returns null when no quiz exists yet.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const gate = await getLessonGate(id, ctx.user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const quiz = await getTenantDb().quiz.findUnique({
      where: { lessonId: id },
      include: {
        questions: {
          orderBy: { sortOrder: "asc" },
          include: { options: { orderBy: { sortOrder: "asc" } } },
        },
      },
    });
    if (!quiz) return jsonOk(null);

    let userProgress = null;
    if (ctx.user) {
      userProgress = await getTenantDb().lessonProgress.findUnique({
        where: { userId_lessonId: { userId: ctx.user.id, lessonId: id } },
        select: { status: true, score: true, completedAt: true },
      });
    }

    // Attempt history for the completed-quiz review card (D-220). `attemptsCount`
    // and `bestScore` are safe to expose always; the reviewable answer key
    // (`lastAttempt.results`) is built ONLY once the learner has completed the
    // lesson, so it can never be read to game a still-open retake.
    let lastAttempt: {
      id: string;
      score: number | null;
      passed: boolean | null;
      createdAt: Date;
      answers: unknown;
      results: QuestionGrade[];
    } | null = null;
    let attemptsCount = 0;
    let bestScore: number | null = null;
    // Time-taken for the most recent attempt, shown on the reopened completed card
    // (D-225). null when never attempted or the attempt predates duration tracking.
    let lastDurationSeconds: number | null = null;
    if (ctx.user) {
      const attempts =
        (await getTenantDb().quizAttempt.findMany({
          where: { userId: ctx.user.id, lessonId: id, score: { not: null } },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            score: true,
            passed: true,
            createdAt: true,
            answers: true,
            durationSeconds: true,
          },
        })) ?? [];
      attemptsCount = attempts.length;
      bestScore = attempts.length ? Math.max(...attempts.map((a) => a.score ?? 0)) : null;
      const last = attempts[0];
      lastDurationSeconds = last?.durationSeconds ?? null;
      // Review only a completed, non-exam quiz: a pooled/shuffled attempt reviews
      // against its per-attempt served snapshot, deferred for now.
      if (userProgress?.status === "COMPLETED" && last?.answers && !isExamQuiz(quiz)) {
        const submitted = last.answers as Record<string, string[]>;
        lastAttempt = {
          id: last.id,
          score: last.score,
          passed: last.passed,
          createdAt: last.createdAt,
          answers: submitted,
          results: quiz.questions.map((q) => gradeQuestion(q, submitted)),
        };
      }
    }

    const responseData = {
      ...quiz,
      userProgress,
      attemptsCount,
      bestScore,
      lastDurationSeconds,
      lastAttempt,
      // Proctoring policy (D-182). null = this course is not proctored, so the
      // player leaves the proctor hook inert.
      proctor: await getProctorPolicy(gate.courseId),
    };

    if (gate.isOwnerOrAdmin) return jsonOk(responseData);

    // Strip the answer key for learners.
    return jsonOk({
      ...responseData,
      questions: quiz.questions.map((q) => {
        const base = {
          ...q,
          explanation: null,
          options: q.options.map(({ isCorrect: _omit, ...o }) => o),
        };
        // Strip the answer key from `data` per type so learners can't read it.
        type PairMedia = { url: string; kind: "IMAGE" | "VIDEO" } | null;
        const d = (q.data ?? {}) as {
          blanks?: { accept: string[] }[];
          pairs?: { left: string; right: string; leftMedia?: PairMedia; rightMedia?: PairMedia }[];
          chart?: ChartData;
          classification?: ClassificationData;
          group?: GroupData;
        };
        if (q.type === "FILL_BLANK") {
          const blanks = d.blanks ?? [];
          return {
            ...base,
            data: {
              blankCount: blanks.length,
              // Which blanks expect a formula → the learner gets a math input
              // there (D-183). Reveals the answer's *shape*, never its content.
              mathBlanks: blanks.map((b) => b.accept.some(containsMath)),
            },
          };
        }
        if (q.type === "CHART") {
          return { ...base, data: d.chart ? { chart: stripChart(d.chart) } : null };
        }
        if (q.type === "CLASSIFICATION") {
          return {
            ...base,
            data: d.classification
              ? { classification: stripClassification(d.classification) }
              : null,
          };
        }
        if (q.type === "GROUP") {
          return { ...base, data: d.group ? { group: stripGroup(d.group) } : null };
        }
        if (q.type === "MATCHING") {
          const pairs = d.pairs ?? [];
          // Shuffle right side as (text + its media) units so media stays attached.
          const rights = shuffle(
            pairs.map((p) => ({ text: p.right, media: p.rightMedia ?? null })),
          );
          return {
            ...base,
            data: {
              lefts: pairs.map((p) => p.left),
              leftsMedia: pairs.map((p) => p.leftMedia ?? null),
              rights: rights.map((r) => r.text),
              rightsMedia: rights.map((r) => r.media),
            },
          };
        }
        return { ...base, data: null };
      }),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/quiz");
  }
}

/** Fisher–Yates shuffle (used to randomise matching answer options). */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── PUT /api/lessons/[id]/quiz ───────────────────────────────────────────────
// Owner/admin replace the whole quiz (questions + options) in one transaction.
async function PUT$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "quiz", { courseId: ctx.courseId });
    const data = quizSchema.parse(await req.json());

    // Randomized draws (pool / shuffle) are premium+ (quiz_random_pool); the plain
    // time limit is free. Only gate when turning a draw feature ON.
    const usesRandom =
      (data.poolSize != null && data.poolSize > 0) ||
      data.shuffleQuestions === true ||
      data.shuffleOptions === true;
    // Every gate below resolves on the course OWNER's tier, never the acting
    // author's (D-203): requirePermission admits an ACCEPTED co-teacher, so an
    // actor gate blocked a free co-teacher from editing content the Ultra owner
    // paid for, and let an Ultra co-teacher add Ultra-only content to a Premium
    // owner's course. Admin bypasses inside requireFeatureForTier.
    if (usesRandom) await requireFeatureForTier(ctx.ownerTier, FEATURES.QUIZ_RANDOM_POOL);

    // Image/video on any question/answer/pair is premium+ (quiz_media). Only gate
    // when media is present; a media-free save (incl. clearing media) is free.
    if (questionsUseMedia(data.questions))
      await requireFeatureForTier(ctx.ownerTier, FEATURES.QUIZ_MEDIA);

    // Interactive chart questions are Ultra (interactive_chart, D-141). Only
    // gate when the payload contains a CHART question; a CHART-free save is free.
    if (questionsUseChart(data.questions))
      await requireFeatureForTier(ctx.ownerTier, FEATURES.INTERACTIVE_CHART);

    // Drag-and-drop classification (top-level or inside a group) is premium+
    // (interactive_classification, D-175); composite GROUP questions are premium+
    // (question_groups). Only gate when the payload actually contains them.
    if (questionsUseClassification(data.questions))
      await requireFeatureForTier(ctx.ownerTier, FEATURES.INTERACTIVE_CLASSIFICATION);
    if (questionsUseGroup(data.questions))
      await requireFeatureForTier(ctx.ownerTier, FEATURES.QUESTION_GROUPS);

    const examFields = {
      timeLimitSeconds:
        data.timeLimitSeconds != null && data.timeLimitSeconds > 0 ? data.timeLimitSeconds : null,
      shuffleQuestions: data.shuffleQuestions ?? false,
      shuffleOptions: data.shuffleOptions ?? false,
      poolSize: data.poolSize != null && data.poolSize > 0 ? data.poolSize : null,
      // Teacher-set attempt cap (D-226); null = unlimited. Not gated by tier.
      maxAttempts: data.maxAttempts != null && data.maxAttempts > 0 ? data.maxAttempts : null,
    };

    await getTenantDb().$transaction(
      async (tx) => {
        const quiz = await tx.quiz.upsert({
          where: { lessonId: id },
          update: { passingScore: data.passingScore, required: data.required, ...examFields },
          create: {
            lessonId: id,
            passingScore: data.passingScore,
            required: data.required,
            ...examFields,
          },
        });
        // A required quiz must actually gate completion — a manual mark-complete
        // would silently void it, so force the enforced flag on (D-143). The
        // lesson PATCH rejects lowering it while the quiz stays required.
        if (data.required) {
          await tx.lesson.update({ where: { id }, data: { completionEnforced: true } });
        }
        await tx.question.deleteMany({ where: { quizId: quiz.id } });
        // Create all questions concurrently (vs. sequential for-loop) to avoid
        // exceeding the interactive transaction timeout on high-latency envs (Vercel → DB).
        await Promise.all(
          data.questions.map((q, qi) =>
            tx.question.create({
              data: {
                quizId: quiz.id,
                prompt: q.prompt,
                type: q.type,
                explanation: q.explanation,
                // A GROUP's points are the sum of its children's (its own `points`
                // field is meaningless) — store the computed total so stats/gradebook
                // that read Question.points stay correct.
                points:
                  q.type === "GROUP" && q.data?.group
                    ? groupPoints(q.data.group as GroupData)
                    : q.points,
                sortOrder: qi,
                atSeconds: q.atSeconds ?? null,
                data: q.data ? (q.data as Prisma.InputJsonValue) : Prisma.JsonNull,
                mediaUrl: q.mediaUrl ?? null,
                mediaKind: q.mediaKind ?? null,
                options: {
                  create: q.options.map((o, oi) => ({
                    text: o.text,
                    isCorrect: o.isCorrect,
                    sortOrder: oi,
                    mediaUrl: o.mediaUrl ?? null,
                    mediaKind: o.mediaKind ?? null,
                  })),
                },
              },
            }),
          ),
        );
      },
      { timeout: 15000 }, // raise from default 5 s → 15 s for large quizzes
    );
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "PUT /api/lessons/[id]/quiz");
  }
}

// ─── DELETE /api/lessons/[id]/quiz ─────────────────────────────────────────────
// Owner/admin remove the whole quiz (used when a teacher turns OFF in-video
// questions). Idempotent: succeeds even when no quiz exists. Questions + options
// cascade via the schema FKs.
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "quiz", { courseId: ctx.courseId });
    await getTenantDb().quiz.deleteMany({ where: { lessonId: id } });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/lessons/[id]/quiz");
  }
}

export const GET = withTenant(GET$route);
export const PUT = withTenant(PUT$route);
export const DELETE = withTenant(DELETE$route);
