import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { getProctorPolicy } from "@/lib/proctor-config";
import { gradeQuestion, type QuestionGrade } from "@/lib/quiz-grade";
import { isExamQuiz } from "@/lib/quiz-exam";
import { stripChart, type ChartData } from "@/lib/chart-question";
import { stripClassification, type ClassificationData } from "@/lib/classification-question";
import { groupPoints, stripGroup, type GroupData } from "@/lib/group-question";
import { stripOrdering, type OrderingData } from "@/lib/ordering-question";
import { containsMath } from "@/lib/math-answer";
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectQuestionMediaUrls } from "@/lib/media-ref-keys";
import { blankIsDropdown, serveBlankOptions } from "@/lib/fill-blank-question";
import { assembleRights, resolveMatchStyle } from "@/lib/matching-question";
import { attemptKeyOf, resolveAudioMaxPlays } from "@/lib/quiz-audio-plays";
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import { planQuizSave } from "@/lib/quiz-save-plan";
import {
  canSeeTranscript,
  readQuestionTranscript,
  resolveReveal,
  resolveTranscript,
} from "@/lib/audio-transcript";
import {
  questionsUseChart,
  questionsUseClassification,
  questionsUseGroup,
  questionsUseMedia,
  questionsUseOrdering,
  quizSchema,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id]/quiz ───────────────────────────────────────────────
// Owner/admin get the full quiz (incl. correct answers, for authoring). Students
// get it with `isCorrect` STRIPPED, and only when the module is unlocked.
// Returns null when no quiz exists yet.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    // Mô phỏng học sinh chặt (D-349): nhân sự tự nguyện bỏ mọi đường vòng của
    // mình. `getLessonGate` áp cờ này vào cổng gating; `staffBypass` dưới đây là
    // vế thứ hai — nếu quên, khoá module chỉ còn là trang trí.
    const simulate = req.nextUrl.searchParams.get("simulate") === "1";

    const gate = await getLessonGate(id, user, {
      simulate,
    });
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    const staffBypass = gate.isOwnerOrAdmin && !simulate;
    if (gate.lock.locked && !staffBypass) return jsonError(403, "This module is locked");

    const quiz = await prisma.quiz.findUnique({
      where: { lessonId: id },
      include: {
        questions: {
          orderBy: { sortOrder: "asc" },
          include: { options: { orderBy: { sortOrder: "asc" } } },
        },
      },
    });
    if (!quiz) return jsonOk(null);

    const userProgress = await prisma.lessonProgress.findUnique({
      where: { userId_lessonId: { userId: user.id, lessonId: id } },
      select: { status: true, score: true, completedAt: true },
    });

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
    const attempts =
      (await prisma.quizAttempt.findMany({
        where: { userId: user.id, lessonId: id, score: { not: null } },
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
    const attemptsCount = attempts.length;
    const bestScore = attempts.length ? Math.max(...attempts.map((a) => a.score ?? 0)) : null;
    const last = attempts[0];
    const lastDurationSeconds = last?.durationSeconds ?? null;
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

    // Người đang MÔ PHỎNG phải đi tiếp xuống đường học sinh bên dưới — nếu
    // return ở đây thì "màn hình học sinh" của họ hiện nguyên đáp án (D-349).
    if (staffBypass) return jsonOk(responseData);

    // Audio play budget (D-250): how many plays this learner has already spent on
    // each question, in ONE query for the whole lesson.
    // `attemptKey: ""` because a non-exam quiz creates no attempt; the exam path
    // lives in start/route.ts and passes its own attempt id.
    const playRows = await prisma.quizAudioPlay.findMany({
      where: { userId: user.id, lessonId: id, attemptKey: attemptKeyOf(null) },
      select: { questionId: true, plays: true },
    });
    const playsByQuestion = new Map(playRows.map((r) => [r.questionId, r.plays]));

    // File-level transcripts for every audio prompt in this quiz, in one query
    // (D-251).
    const assetTranscripts = await loadAssetTranscripts(
      quiz.questions.filter((q) => q.mediaKind === "AUDIO").map((q) => q.mediaUrl),
    );
    // The learner may read an `after_submit` transcript exactly when they can read
    // the answer key — i.e. when this route rebuilt a reviewable attempt above. A
    // learner who submitted and FAILED therefore gets neither, matching D-228.
    const hasSubmitted = lastAttempt !== null;

    // Strip the answer key for learners.
    return jsonOk({
      ...responseData,
      questions: quiz.questions.map((q) => {
        const base = {
          ...q,
          explanation: null,
          options: q.options.map(({ isCorrect: _omit, ...o }) => o),
          // Audio play budget (D-250) — only for a question whose prompt carries audio.
          ...(q.mediaKind === "AUDIO"
            ? {
                audioMaxPlays: resolveAudioMaxPlays(q.data),
                audioPlaysUsed: playsByQuestion.get(q.id) ?? 0,
              }
            : {}),
          // Transcript (D-251). Hoisted to the top level on purpose: the per-type
          // strip below REPLACES `data`, so anything nested there would be dropped
          // for most question types — the same reason audioMaxPlays sits here.
          // null (not omitted) when audio exists but is not revealed yet, so the
          // client can tell "no transcript authored" from "not yet".
          ...(q.mediaKind === "AUDIO"
            ? {
                audioTranscript: canSeeTranscript({
                  reveal: resolveReveal(q.data),
                  submitted: hasSubmitted,
                  // The owner/admin path already returned above with `data` intact.
                  isOwnerOrAdmin: false,
                })
                  ? resolveTranscript(
                      readQuestionTranscript(q.data),
                      assetTranscripts.get(q.mediaUrl ?? ""),
                    )
                  : null,
              }
            : {}),
        };
        // Strip the answer key from `data` per type so learners can't read it.
        type PairMedia = { url: string; kind: "IMAGE" | "VIDEO" } | null;
        const d = (q.data ?? {}) as {
          blanks?: { accept: string[]; distractors?: string[] }[];
          pairs?: { left: string; right: string; leftMedia?: PairMedia; rightMedia?: PairMedia }[];
          extraRights?: string[];
          matchStyle?: string;
          chart?: ChartData;
          classification?: ClassificationData;
          ordering?: OrderingData;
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
              // A dropdown blank needs no keyboard at all, so dropdown wins (D-253).
              mathBlanks: blanks.map((b) => !blankIsDropdown(b) && b.accept.some(containsMath)),
              // The option list per blank, shuffled server-side so the correct
              // answer is not identifiable by position (D-253). null = typed blank.
              blankOptions: serveBlankOptions(blanks),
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
        if (q.type === "ORDERING") {
          // Stripping IS shuffling here: the authored order is the whole answer key, so
          // serving it would leak the answer in DevTools no matter what the UI draws.
          return { ...base, data: d.ordering ? { ordering: stripOrdering(d.ordering) } : null };
        }
        if (q.type === "GROUP") {
          return { ...base, data: d.group ? { group: stripGroup(d.group) } : null };
        }
        if (q.type === "MATCHING") {
          const pairs = d.pairs ?? [];
          // Right column = the pairs' answers + any distractor (D-249), shuffled as
          // (text + its media) units so media stays attached to its own text.
          // Style quyết định cột phải có gộp đáp án trùng hay không (dropdown gộp).
          const matchStyle = resolveMatchStyle(d.matchStyle);
          const { rights, rightsMedia } = assembleRights(pairs, d.extraRights, {
            style: matchStyle,
          });
          return {
            ...base,
            data: {
              lefts: pairs.map((p) => p.left),
              leftsMedia: pairs.map((p) => p.leftMedia ?? null),
              rights,
              rightsMedia,
              matchStyle,
            },
          };
        }
        return { ...base, data: null };
      }),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/quiz", req);
  }
}

// ─── PUT /api/lessons/[id]/quiz ───────────────────────────────────────────────
// Owner/admin replace the whole quiz (questions + options) in one transaction.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    const perm = await requirePermission(req, "update", "quiz", { courseId: ctx.courseId });
    const data = quizSchema.parse(await req.json());

    // Randomized draws (pool / shuffle) are premium+ (quiz_random_pool); the plain
    // time limit is free. Only gate when turning a draw feature ON.
    const usesRandom =
      (data.poolSize != null && data.poolSize > 0) ||
      data.shuffleQuestions === true ||
      data.shuffleOptions === true;
    // Every gate below resolves on the course OWNER's tier for owner and
    // ACCEPTED co-teacher (D-203), while admin bypasses via { isAdmin } (D-487).
    const isAdmin = perm.user?.role === "admin";
    if (usesRandom) {
      await requireFeatureForTier(ctx.ownerTier, FEATURES.QUIZ_RANDOM_POOL, { isAdmin });
    }

    // Image/video on any question/answer/pair is premium+ (quiz_media). Only gate
    // when media is present; a media-free save (incl. clearing media) is free.
    if (questionsUseMedia(data.questions)) {
      await requireFeatureForTier(ctx.ownerTier, FEATURES.QUIZ_MEDIA, { isAdmin });
    }

    // Interactive chart questions are Ultra (interactive_chart, D-141). Only
    // gate when the payload contains a CHART question; a CHART-free save is free.
    if (questionsUseChart(data.questions)) {
      await requireFeatureForTier(ctx.ownerTier, FEATURES.INTERACTIVE_CHART, { isAdmin });
    }

    // Drag-and-drop classification (top-level or inside a group) is premium+
    // (interactive_classification, D-175); composite GROUP questions are premium+
    // (question_groups). Only gate when the payload actually contains them.
    // ORDERING (D-254) reuses the SAME key on purpose — a new feature key with no
    // PlanFeature row on production would resolve to its `false` registry default and lock
    // out paying Premium teachers. One gate call, so a quiz holding both types is not
    // checked twice against the identical key.
    if (questionsUseClassification(data.questions) || questionsUseOrdering(data.questions)) {
      await requireFeatureForTier(ctx.ownerTier, FEATURES.INTERACTIVE_CLASSIFICATION, { isAdmin });
    }
    if (questionsUseGroup(data.questions)) {
      await requireFeatureForTier(ctx.ownerTier, FEATURES.QUESTION_GROUPS, { isAdmin });
    }

    const reflectionField =
      data.askRetakeReflection !== undefined
        ? { askRetakeReflection: data.askRetakeReflection }
        : {};

    const examFields = {
      timeLimitSeconds:
        data.timeLimitSeconds != null && data.timeLimitSeconds > 0 ? data.timeLimitSeconds : null,
      shuffleQuestions: data.shuffleQuestions ?? false,
      shuffleOptions: data.shuffleOptions ?? false,
      poolSize: data.poolSize != null && data.poolSize > 0 ? data.poolSize : null,
      // Teacher-set attempt cap (D-226); null = unlimited. Not gated by tier.
      maxAttempts: data.maxAttempts != null && data.maxAttempts > 0 ? data.maxAttempts : null,
      ...reflectionField,
    };

    const savedQuestions = await prisma.$transaction(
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

        const existing = await tx.question.findMany({
          where: { quizId: quiz.id },
          select: { id: true, options: { select: { id: true } } },
        });
        const plan = planQuizSave(existing, data.questions);

        if (plan.deletes.length > 0) {
          await tx.question.deleteMany({
            where: { id: { in: plan.deletes }, quizId: quiz.id },
          });
        }

        const questionFields = (q: (typeof data.questions)[number], sortOrder: number) => ({
          prompt: q.prompt,
          type: q.type,
          explanation: q.explanation ?? null,
          // A GROUP's points are the sum of its children's (its own `points`
          // field is meaningless) — store the computed total so stats/gradebook
          // that read Question.points stay correct.
          points:
            q.type === "GROUP" && q.data?.group ? groupPoints(q.data.group as GroupData) : q.points,
          sortOrder,
          atSeconds: q.atSeconds ?? null,
          data: q.data ? (q.data as Prisma.InputJsonValue) : Prisma.JsonNull,
          mediaUrl: q.mediaUrl ?? null,
          mediaKind: q.mediaKind ?? null,
        });

        const result: Array<{ id: string; optionIds: string[] }> = new Array(data.questions.length);

        // Run updates and creates concurrently to stay within the transaction timeout.
        await Promise.all([
          ...plan.updates.map(async (u) => {
            await tx.question.update({
              where: { id: u.id, quizId: quiz.id },
              data: questionFields(u.question, u.payloadIndex),
              select: { id: true },
            });
            if (u.optionDeletes.length > 0) {
              await tx.questionOption.deleteMany({
                where: { id: { in: u.optionDeletes }, questionId: u.id },
              });
            }
            const optionIds = new Array<string>(u.question.options.length);
            await Promise.all([
              ...u.optionUpdates.map(async (ou) => {
                await tx.questionOption.update({
                  where: { id: ou.id, questionId: u.id },
                  data: {
                    text: ou.option.text,
                    isCorrect: ou.option.isCorrect,
                    sortOrder: ou.payloadIndex,
                    mediaUrl: ou.option.mediaUrl ?? null,
                    mediaKind: ou.option.mediaKind ?? null,
                  },
                  select: { id: true },
                });
                optionIds[ou.payloadIndex] = ou.id;
              }),
              ...u.optionCreates.map(async (oc) => {
                const createdOpt = await tx.questionOption.create({
                  data: {
                    questionId: u.id,
                    text: oc.option.text,
                    isCorrect: oc.option.isCorrect,
                    sortOrder: oc.payloadIndex,
                    mediaUrl: oc.option.mediaUrl ?? null,
                    mediaKind: oc.option.mediaKind ?? null,
                  },
                  select: { id: true },
                });
                optionIds[oc.payloadIndex] = createdOpt.id;
              }),
            ]);
            result[u.payloadIndex] = { id: u.id, optionIds };
          }),
          ...plan.creates.map(async (c) => {
            const created = await tx.question.create({
              data: {
                quizId: quiz.id,
                ...questionFields(c.question, c.payloadIndex),
                options: {
                  create: c.question.options.map((o, oi) => ({
                    text: o.text,
                    isCorrect: o.isCorrect,
                    sortOrder: oi,
                    mediaUrl: o.mediaUrl ?? null,
                    mediaKind: o.mediaKind ?? null,
                  })),
                },
              },
              select: {
                id: true,
                options: { orderBy: { sortOrder: "asc" }, select: { id: true } },
              },
            });
            result[c.payloadIndex] = {
              id: created.id,
              optionIds: (created.options ?? []).map((o) => o.id),
            };
          }),
        ]);

        return result;
      },
      { timeout: 15000 }, // raise from default 5 s → 15 s for large quizzes
    );

    // Index media nằm trong JSONB (spec §7, pha C): thẻ CLASSIFICATION, media của
    // cặp MATCHING, và option INLINE của con GROUP (option con GROUP không có row
    // `QuestionOption`). CỐ Ý bỏ `mediaUrl` cấp câu hỏi/option: pha B đã đếm
    // chúng từ cột SQL, gom lại ở đây là đếm đôi.
    //
    // Chạy NGOÀI transaction lưu quiz: đây là bảng index phái sinh, và một lỗi ở
    // đây không được phép cuộn ngược bản lưu của giáo viên.
    await syncBodyMediaRefs(
      { source: "QUIZ", lessonId: id },
      collectQuestionMediaUrls(data.questions),
    );

    if (perm?.user) {
      await recordCourseEdit({
        courseId: ctx.courseId,
        actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
        targetType: "QUIZ",
        targetId: id,
        targetLabel: async () =>
          (await prisma.lesson.findUnique({ where: { id }, select: { title: true } }))?.title,
        action: "UPDATE",
        fields: [],
        lessonId: id,
      });
    }

    return jsonOk({ ok: true, questions: savedQuestions });
  } catch (error) {
    return handleApiError(error, "PUT /api/lessons/[id]/quiz", req);
  }
}

// ─── DELETE /api/lessons/[id]/quiz ─────────────────────────────────────────────
// Owner/admin remove the whole quiz (used when a teacher turns OFF in-video
// questions). Idempotent: succeeds even when no quiz exists. Questions + options
// cascade via the schema FKs.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    const perm = await requirePermission(req, "update", "quiz", { courseId: ctx.courseId });
    await prisma.quiz.deleteMany({ where: { lessonId: id } });
    // Ref của quiz neo theo `lessonId`, KHÔNG theo `quizId` (một bài học có hai
    // nguồn ref cùng neo vào nó — thân bài và quiz). Xoá quiz vì thế KHÔNG
    // cascade ref: bỏ dòng này thì ảnh cũ vĩnh viễn bị 409 chặn dù quiz đã biến
    // mất, và không còn bề mặt nào gỡ được nó.
    await syncBodyMediaRefs({ source: "QUIZ", lessonId: id }, []);
    if (perm?.user) {
      await recordCourseEdit({
        courseId: ctx.courseId,
        actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
        targetType: "QUIZ",
        targetId: id,
        targetLabel: async () =>
          (await prisma.lesson.findUnique({ where: { id }, select: { title: true } }))?.title,
        action: "DELETE",
        lessonId: id,
      });
    }
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/lessons/[id]/quiz", req);
  }
}
