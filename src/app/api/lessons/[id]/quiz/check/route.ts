import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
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
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const gate = await getLessonGate(id, user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const { questionId, answers } = quizCheckSchema.parse(await req.json());

    const question = await prisma.question.findFirst({
      where: { id: questionId, quiz: { lessonId: id }, atSeconds: { not: null } },
      include: { options: { select: { id: true, isCorrect: true } } },
    });
    if (!question) return jsonError(404, "Checkpoint question not found");

    // Choice grading, same comparison as /quiz/submit: the selected option-id
    // set must equal the correct set. Non-choice types never appear as
    // checkpoints (the checkpoint dialog renders choice/true-false only).
    if (question.options.length === 0) {
      return jsonError(400, "This question type cannot be checked mid-video");
    }
    const correctIds = question.options
      .filter((o) => o.isCorrect)
      .map((o) => o.id)
      .sort();
    const selected = [...answers].sort();
    const correct =
      correctIds.length === selected.length && correctIds.every((cid, i) => cid === selected[i]);

    return jsonOk({ correct });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/quiz/check");
  }
}
