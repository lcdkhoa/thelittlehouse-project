import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { gradeQuestion, isChoiceType } from "@/lib/quiz-grade";
import { quizCheckSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/check ────────────────────────────────────────
// Grade ONE in-video checkpoint question mid-playback (D-143) so a required
// checkpoint can block playback until answered correctly. Returns {correct}
// only — never the correct option ids or explanation (the learner retries on
// wrong, so revealing the key here would hand out the answer). Persists
// nothing: the official grade of record stays the end-of-video /quiz/submit.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const gate = await getLessonGate(id, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const { questionId, answers, groupAnswers } = quizCheckSchema.parse(await req.json());

    const question = await getTenantDb().question.findFirst({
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

export const POST = withTenant(POST$route);
