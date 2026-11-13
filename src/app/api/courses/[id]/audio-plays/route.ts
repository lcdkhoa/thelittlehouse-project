import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { resolveAudioMaxPlays } from "@/lib/quiz-audio-plays";
import { audioPlaysQuerySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/audio-plays?userId=&lessonId= ──────────────────────
// One learner's audio listening history for one quiz lesson (D-251): per question,
// how many plays were granted and WHEN. Lazy on purpose — the gradebook payload
// carries only the cheap aggregate (GradebookCell.audio), because timestamps for
// every student × question would bloat it for the sake of one chip.
//
// Teacher-side only. `getCourseViewAccess` is the same helper the gradebook route
// uses and it already resolves an ACCEPTED co-teacher as isOwnerOrAdmin (D-139/203);
// admin bypasses ownership entirely (D-196). A learner has no access at all.
//
// Reading the numbers correctly: `attemptKey` is a QuizAttempt id for an exam quiz
// (so each retry has its own budget) or the EMPTY STRING when the quiz creates no
// attempt — in which case the counter spans the LIFETIME of the question, not one
// sitting. The client must label those two cases differently.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    const access = await getCourseViewAccess(courseId, user);
    if (!access?.canView) return jsonError(404, "Course not found");
    if (!access.isOwnerOrAdmin) return jsonError(403, "You do not have permission");

    const { userId, lessonId } = audioPlaysQuerySchema.parse(
      Object.fromEntries(req.nextUrl.searchParams),
    );

    // The lesson must belong to THIS course, or a teacher could read a learner's
    // history from a course they have no part in.
    const lesson = await prisma.lesson.findFirst({
      where: { id: lessonId, module: { courseId } },
      select: { id: true },
    });
    if (!lesson) return jsonError(404, "Lesson not found");

    const questions = await prisma.question.findMany({
      where: { quiz: { lessonId }, mediaKind: "AUDIO" },
      orderBy: { sortOrder: "asc" },
      select: { id: true, prompt: true, sortOrder: true, data: true },
    });
    // Only budgeted questions are reportable: an unlimited one never writes a row.
    const budgeted = questions
      .map((q) => ({ ...q, maxPlays: resolveAudioMaxPlays(q.data) }))
      .filter((q) => q.maxPlays > 0);
    if (budgeted.length === 0) return jsonOk({ questions: [] });

    const rows = await prisma.quizAudioPlay.findMany({
      where: { userId, questionId: { in: budgeted.map((q) => q.id) } },
      orderBy: { createdAt: "asc" },
      select: { questionId: true, attemptKey: true, plays: true, playedAt: true },
    });

    return jsonOk({
      questions: budgeted.map((q) => ({
        questionId: q.id,
        prompt: q.prompt,
        sortOrder: q.sortOrder,
        maxPlays: q.maxPlays,
        entries: rows
          .filter((r) => r.questionId === q.id)
          .map((r) => ({
            attemptKey: r.attemptKey,
            plays: r.plays,
            // The grant route increments before checking the ceiling and never rolls
            // back, so plays past the budget means the learner kept trying.
            exceeded: r.plays > q.maxPlays,
            // `?? []` — rows written before the timeline column existed carry none,
            // and no backfill is possible.
            playedAt: (r.playedAt ?? []).map((d) => d.toISOString()),
          })),
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/audio-plays", req);
  }
}
