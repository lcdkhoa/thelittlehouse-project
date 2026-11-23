import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { reportError } from "@/lib/observability";
import { prisma } from "@/lib/prisma";
import { gradeQuestion, isChoiceType } from "@/lib/quiz-grade";
import { quizCheckSchema } from "@/lib/validation";
import { checkpointOrdinal } from "@/lib/video-watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/check ────────────────────────────────────────
// Grade ONE in-video checkpoint question mid-playback (D-143, D-443 #19) so a required
// checkpoint can block playback until answered correctly. Returns {correct}
// only — never the correct option ids or explanation (the learner retries on
// wrong, so revealing the key here would hand out the answer). Also records the
// student's FIRST answer per checkpoint so it survives later edits; the official
// grade of record stays the end-of-video /quiz/submit.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const { questionId, answers, groupAnswers, recordOnly } = quizCheckSchema.parse(
      await req.json(),
    );

    const question = await prisma.question.findFirst({
      where: { id: questionId, quiz: { lessonId: id }, atSeconds: { not: null } },
      include: { options: { select: { id: true, isCorrect: true } } },
    });
    if (!question) return jsonError(404, "Checkpoint question not found");

    // A choice question with no options has no answer key to compare against —
    // grading it would vacuously "pass" (empty selection === empty correct set).
    if (isChoiceType(question.type) && question.options.length === 0) {
      return jsonError(400, "This question type cannot be checked mid-video");
    }

    // Grade with the SAME helper as /quiz/submit, so a checkpoint of any type
    // (fill-blank, matching, chart, classification, group, …) is judged exactly
    // as it will be at final submission. A GROUP reads its children out of the
    // composite-keyed map, hence the merge.
    const { correct } = gradeQuestion(question, {
      [question.id]: answers,
      ...(groupAnswers ?? {}),
    });

    // Best-effort first-answer recording. The official grade of record remains
    // /quiz/submit; a failure here must never change the grading response.
    const canRecord =
      user.role !== "teacher" &&
      user.role !== "admin" &&
      !gate.isOwnerOrAdmin &&
      gate.type === "VIDEO";

    if (canRecord) {
      try {
        const enrollment = await prisma.enrollment.findUnique({
          where: { userId_courseId: { userId: user.id, courseId: gate.courseId } },
          select: { id: true },
        });
        if (enrollment) {
          const checkpoints = await prisma.question.findMany({
            where: { quiz: { lessonId: id }, atSeconds: { not: null } },
            select: { id: true, atSeconds: true, sortOrder: true },
          });
          const ordinal = checkpointOrdinal(
            checkpoints.map((checkpoint) => ({
              id: checkpoint.id,
              atSeconds: checkpoint.atSeconds as number,
              sortOrder: checkpoint.sortOrder,
            })),
            question.id,
          );
          if (ordinal !== null) {
            await prisma.checkpointFirstAnswer.createMany({
              data: [
                {
                  userId: user.id,
                  lessonId: id,
                  ordinal,
                  questionId: question.id,
                  atSeconds: question.atSeconds as number,
                  correct,
                },
              ],
              skipDuplicates: true,
            });
          }
        }
      } catch (error) {
        reportError(error, {
          source: "api",
          level: "warn",
          route: "POST /api/lessons/[id]/quiz/check",
        });
      }
    }

    if (recordOnly === true) return jsonOk({ recorded: true });
    return jsonOk({ correct });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/check", req);
  }
}
