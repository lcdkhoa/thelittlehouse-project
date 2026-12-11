import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { isExamQuiz } from "@/lib/quiz-exam";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  attemptKeyOf,
  PLAY_TIMELINE_CAP,
  remainingPlays,
  resolveAudioMaxPlays,
} from "@/lib/quiz-audio-plays";
import { quizAudioPlaySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/audio-play ───────────────────────────────────
// Claim ONE play of a quiz question's audio (D-250). This is the source of truth
// for the "listen at most N times" rule: the client never decides whether it may
// play, it has to ask here, so reloading the page / clearing localStorage /
// re-logging-in / switching device does not hand out a fresh budget. Out of plays
// ⇒ 403 and NO url is returned.
//
// Known limitation, accepted deliberately (owner, 2026-07-25): the audio still
// lives on the public R2 domain, so anyone who copies the url can download the
// file and replay it offline. What this route stops is the realistic workaround,
// not a determined one.
//
// Plain owner/admin previews are never limited — they persist nothing, so there
// is nothing to count against. Teacher simulation IS limited, but plays are counted
// locally in the browser (ephemeral state). The server route short-circuits for
// owner/admin as defence in depth.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const gate = await getLessonGate(id, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const { questionId, attemptId } = quizAudioPlaySchema.parse(await req.json());

    // The question must belong to THIS lesson's quiz — otherwise the endpoint
    // would double as a way to fish media urls out of other courses.
    const question = await prisma.question.findFirst({
      where: { id: questionId, quiz: { lessonId: id } },
      select: {
        id: true,
        data: true,
        mediaUrl: true,
        mediaKind: true,
        quiz: {
          select: {
            timeLimitSeconds: true,
            poolSize: true,
            shuffleQuestions: true,
            shuffleOptions: true,
            lesson: { select: { type: true } },
          },
        },
      },
    });
    if (!question) return jsonError(404, "Question not found");
    if (!question.mediaUrl || question.mediaKind !== "AUDIO")
      return jsonError(400, "This question has no audio");

    const maxPlays = resolveAudioMaxPlays(question.data);

    // Nothing to enforce: an unlimited question, or a preview that cannot be
    // counted. Return the url without touching the budget table.
    if (maxPlays === 0 || gate.isOwnerOrAdmin) {
      return jsonOk({
        url: question.mediaUrl,
        maxPlays,
        playsUsed: 0,
        remaining: null,
        unlimited: true,
      });
    }

    // From here on: a real learner on a limited question.
    assertLearner(user);
    const enrolled = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId: gate.courseId } },
      select: { id: true },
    });
    if (!enrolled) throw new AuthError(403, "Enroll in this course to take the quiz");

    await enforceRateLimit(`audio-play:${user.id}`, {
      name: "quiz-audio-play",
      limit: 60,
      windowSec: 60,
    });

    const perAttempt = question.quiz?.lesson?.type === "QUIZ" && isExamQuiz(question.quiz);
    if (perAttempt) {
      if (!attemptId) {
        return jsonError(400, "Missing attemptId for a timed/pooled quiz");
      }
      const latest = await prisma.quizAttempt.findFirst({
        where: { userId: user.id, lessonId: id },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (latest?.id !== attemptId) {
        return jsonError(404, "Attempt not found");
      }
    }

    const attemptKey = attemptKeyOf(perAttempt ? attemptId! : null);

    // Increment FIRST, then check the ceiling. Reading-then-writing would let two
    // tabs both see "1 play left" and both play. The counter is deliberately NOT
    // rolled back when it overshoots: one claim = one play spent, otherwise
    // spamming claims and discarding them would be a free way past the limit.
    const now = new Date();
    const row = await prisma.quizAudioPlay.upsert({
      where: {
        userId_questionId_attemptKey: { userId: user.id, questionId: question.id, attemptKey },
      },
      create: {
        userId: user.id,
        lessonId: id,
        questionId: question.id,
        attemptKey,
        plays: 1,
        playedAt: [now],
      },
      update: { plays: { increment: 1 }, playedAt: { push: now } },
      select: { plays: true, playedAt: true },
    });

    // Trim past the cap, keeping the EARLIEST entries — the start of the run is the
    // informative part, and a learner spamming after exhaustion must not be able to
    // push the array (or this row's size) without bound. Only fires once the cap is
    // exceeded, which is rare and already rate-limited. `?? []` because rows written
    // before this column existed have no timeline and none can be backfilled.
    const timeline = row.playedAt ?? [];
    if (timeline.length > PLAY_TIMELINE_CAP) {
      await prisma.quizAudioPlay.update({
        where: {
          userId_questionId_attemptKey: { userId: user.id, questionId: question.id, attemptKey },
        },
        data: { playedAt: timeline.slice(0, PLAY_TIMELINE_CAP) },
      });
    }

    if (row.plays > maxPlays) return jsonError(403, "AUDIO_PLAYS_EXHAUSTED");

    return jsonOk({
      url: question.mediaUrl,
      maxPlays,
      playsUsed: row.plays,
      remaining: remainingPlays(maxPlays, row.plays),
      unlimited: false,
    });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/audio-play", req);
  }
}
