import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, AuthError, getAuthContext } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { signGuest } from "@/lib/guest-sign";
import { enforceRateLimit, RateLimitError } from "@/lib/rate-limit";
import { verifyShareToken } from "@/lib/share-access";
import { getProctorPolicy } from "@/lib/proctor-config";
import { stripChart, type ChartData } from "@/lib/chart-question";
import { stripClassification, type ClassificationData } from "@/lib/classification-question";
import { stripGroup, type GroupData } from "@/lib/group-question";
import { stripOrdering, type OrderingData } from "@/lib/ordering-question";
import { containsMath } from "@/lib/math-answer";
import { blankIsDropdown, serveBlankOptions } from "@/lib/fill-blank-question";
import { assembleRights, resolveMatchStyle } from "@/lib/matching-question";
import { attemptKeyOf, resolveAudioMaxPlays } from "@/lib/quiz-audio-plays";
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import {
  canSeeTranscript,
  readQuestionTranscript,
  resolveReveal,
  resolveTranscript,
} from "@/lib/audio-transcript";
import { drawServed, isExamQuiz, type ServedEntry } from "@/lib/quiz-exam";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/start ────────────────────────────────────────
// Begin a timed/pooled/shuffled quiz attempt. Draws the per-attempt served
// question set, creates a PENDING QuizAttempt (score null until submit), and
// returns the sanitized served questions (answer key stripped) in served order.
// The attempt cap (teacher-set Quiz.maxAttempts, D-226) is enforced HERE for exam
// quizzes, so starting consumes an attempt (prevents re-rolling the pool for free).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const user = ctx.user;
    // Mô phỏng học sinh chặt (D-349) — chốt thứ hai nằm ở guard khoá module bên
    // dưới; thiếu nó thì khoá chỉ là trang trí, server vẫn phát đề.
    const simulate = req.nextUrl?.searchParams?.get("simulate") === "1";
    const shareToken = req.nextUrl?.searchParams?.get("share");
    const anon = !user;

    if (anon) {
      await enforceRateLimit("guest-quiz-start:" + clientIp(req), {
        name: "quiz-start",
        limit: 60,
        windowSec: 60,
      });
    }

    const gate = await getLessonGate(id, user, {
      simulate,
      guestToken: shareToken ?? undefined,
    });
    if (!gate) return jsonError(404, "Lesson not found");

    // Share token access (D-233, D-443, D-444): a visitor (guest or logged-in non-enrolled user)
    // whose token matches the lesson's course walks the exact student exam draw
    // but persists NOTHING — just like preview. The token grants access in place of canView.
    const hasShareAccess =
      gate.canView || (shareToken ? await verifyShareToken(gate.courseId, shareToken) : false);
    if (!user && !hasShareAccess) return jsonError(401, "Authentication required");
    if (!hasShareAccess) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !(gate.isOwnerOrAdmin && !simulate)) {
      return jsonError(403, "This module is locked");
    }

    // Full-simulation preview (D-227): an owner/admin previewing their own course
    // walks the exact student exam path to truly experience it — draws the served
    // set + returns the timer — but persists NOTHING (no attempt, no enrollment
    // requirement, no cap). Honored only for owner/admin so students can't dodge
    // attempt tracking with ?preview=1.
    const preview = req.nextUrl?.searchParams?.get("preview") === "1" && gate.isOwnerOrAdmin;
    // Ephemeral = draw without persisting: owner/admin preview OR non-enrolled viewer OR anonymous guest.
    const ephemeral = preview || !gate.canView || !user;
    // Teachers author, they don't learn (D-150) — but preview is an authoring
    // affordance, and ephemeral share draws have no persisted attempt, so the learner guard is skipped.
    if (!ephemeral) assertLearner(user!);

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

    // Preview/guest draw the same served set but persist nothing — no attempt id,
    // and the client submits ephemerally (grading only the served subset, D-227/233).
    let attemptId: string | null = null;
    let startedAt: Date | null = new Date();
    if (!ephemeral) {
      // Starting requires an EXISTING enrollment (D-151) — an attempt is consumed
      // here, and submit enforces the same rule.
      const enrolled = await prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: user!.id, courseId: gate.courseId } },
        select: { id: true },
      });
      if (!enrolled) throw new AuthError(403, "Enroll in this course to take the quiz");

      // Attempt cap + atomic create (Serializable): starting consumes an attempt.
      // Teacher-set Quiz.maxAttempts (D-226); null = unlimited.
      const attemptCap = quiz.maxAttempts;
      const attempt = await prisma.$transaction(
        async (tx) => {
          const used = await tx.quizAttempt.count({ where: { userId: user!.id, lessonId: id } });
          if (attemptCap != null && used >= attemptCap)
            throw new RateLimitError("Quiz attempt limit reached");
          return tx.quizAttempt.create({
            data: {
              userId: user!.id,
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
      attemptId = attempt.id;
      startedAt = attempt.startedAt;
    }

    // Audio play budget (D-250), scoped to THIS attempt so a permitted retry gets a
    // fresh set of plays. An ephemeral draw (guest / owner preview) has no attempt
    // and persists nothing, so it gets no budget — its player stays unlimited.
    const playRows = ephemeral
      ? []
      : await prisma.quizAudioPlay.findMany({
          where: { userId: user!.id, lessonId: id, attemptKey: attemptKeyOf(attemptId) },
          select: { questionId: true, plays: true },
        });
    const playsByQuestion = new Map(playRows.map((r) => [r.questionId, r.plays]));

    // File-level transcripts for the audio prompts in this draw (D-251).
    const assetTranscripts = await loadAssetTranscripts(
      quiz.questions.filter((q) => q.mediaKind === "AUDIO").map((q) => q.mediaUrl),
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
        // Audio budget (D-250, D-443 #18): signed-in learner, teacher simulation, or guest.
        // For guest/simulate, audioPlaysUsed is 0; client counts locally.
        ...(q.mediaKind === "AUDIO" && (!ephemeral || simulate || anon)
          ? {
              audioMaxPlays: resolveAudioMaxPlays(q.data),
              audioPlaysUsed: playsByQuestion.get(q.id) ?? 0,
            }
          : {}),
        // Transcript (D-251). On this path `submitted` is always false — a freshly
        // started attempt holds no result yet — so only an `always` transcript is
        // served here; an `after_submit` one arrives with the graded results.
        ...(q.mediaKind === "AUDIO"
          ? {
              audioTranscript: canSeeTranscript({
                reveal: resolveReveal(q.data),
                submitted: false,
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
      if (q.type === "FILL_BLANK") {
        const d = (q.data ?? {}) as { blanks?: { accept: string[]; distractors?: string[] }[] };
        const blanks = d.blanks ?? [];
        return {
          ...base,
          options: [],
          // Mirror the non-exam GET stripper: a blank whose answer key carries
          // math must be flagged so the learner gets a math input, not a plain
          // text field (D-183/186) — unless it is a dropdown blank, which needs
          // no keyboard (D-253). Reveals the answer's *shape*, never content.
          data: {
            blankCount: blanks.length,
            mathBlanks: blanks.map((b) => !blankIsDropdown(b) && b.accept.some(containsMath)),
            blankOptions: serveBlankOptions(blanks),
          },
        };
      }
      if (q.type === "MATCHING") {
        type PairMedia = { url: string; kind: "IMAGE" | "VIDEO" } | null;
        const d = (q.data ?? {}) as {
          pairs?: { left: string; right: string; leftMedia?: PairMedia; rightMedia?: PairMedia }[];
          extraRights?: string[];
          matchStyle?: string;
        };
        const pairs = d.pairs ?? [];
        // Right column = the pairs' answers + any distractor (D-249). Carry the
        // quiz_media attachments (D-140) too: dropping the media made image/video
        // matching questions unanswerable in an exam.
        // Style quyết định cột phải có gộp đáp án trùng hay không (dropdown gộp).
        const matchStyle = resolveMatchStyle(d.matchStyle);
        const { rights, rightsMedia } = assembleRights(pairs, d.extraRights, {
          style: matchStyle,
        });
        return {
          ...base,
          options: [],
          data: {
            lefts: pairs.map((p) => p.left),
            leftsMedia: pairs.map((p) => p.leftMedia ?? null),
            rights,
            rightsMedia,
            matchStyle,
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
      if (q.type === "ORDERING") {
        // Stripping IS shuffling here: the authored order is the whole answer key. This is
        // the SECOND serve path — missing it would leak the key for every pooled/timed exam.
        const d = (q.data ?? {}) as { ordering?: OrderingData };
        return {
          ...base,
          options: [],
          data: d.ordering ? { ordering: stripOrdering(d.ordering) } : null,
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

    let guestTicket: string | undefined;
    if (anon && hasShareAccess) {
      const durationSec = quiz.timeLimitSeconds ?? 3600;
      guestTicket = signGuest(
        {
          lessonId: id,
          courseId: gate.courseId,
          startedAt: startedAt?.toISOString() ?? new Date().toISOString(),
          served: served.map((s: ServedEntry) => s.questionId),
          token: shareToken ?? undefined,
        },
        "quiz",
        durationSec + 600,
      );
    }

    return jsonOk({
      attemptId,
      startedAt,
      timeLimitSeconds: quiz.timeLimitSeconds,
      passingScore: quiz.passingScore,
      questions,
      // Proctoring policy (D-182). null = this course is not proctored.
      proctor: await getProctorPolicy(gate.courseId),
      guestTicket,
    });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/start", req);
  }
}
