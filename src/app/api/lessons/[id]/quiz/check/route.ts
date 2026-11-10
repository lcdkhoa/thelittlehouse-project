import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { AuthError, getAuthContext } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { gradeQuestion, isChoiceType } from "@/lib/quiz-grade";
import { quizCheckSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/check ────────────────────────────────────────
// Grade ONE in-video checkpoint question mid-playback (D-143, D-443 #19) so a required
// checkpoint can block playback until answered correctly. Returns {correct}
// only — never the correct option ids or explanation (the learner retries on
// wrong, so revealing the key here would hand out the answer). Persists
// nothing: the official grade of record stays the end-of-video /quiz/submit.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getAuthContext(req);
    const user = ctx.user;
    const shareToken = req.nextUrl?.searchParams?.get("share");
    const isGuest = !user && !!shareToken;

    if (!user && !isGuest) {
      throw new AuthError(401, "Authentication required");
    }

    if (isGuest) {
      await enforceRateLimit("guest-quiz-check:" + clientIp(req), {
        name: "quiz-check",
        limit: 60,
        windowSec: 60,
      });
    }

    const gate = await getLessonGate(id, user, {
      guestToken: isGuest ? shareToken : undefined,
    });
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const { questionId, answers, groupAnswers } = quizCheckSchema.parse(await req.json());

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

    return jsonOk({ correct });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/check");
  }
}
