import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { hintsUnlocked, parseQuestions } from "@/lib/assignment-questions";
import { requireAuth } from "@/lib/auth";
import { resolveDueAt } from "@/lib/class-schedule-core";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/lessons/[id]/assignment/hints ───────────────────────────────────
// Sample answers + explanations for a multi-question writing assignment (D-256).
// A route of its own, deliberately separate from the config payload, because this
// is the answer key: the content is only ever sent once the hints are unlocked
// (submitted / permanently closed / teacher). Before that the response carries
// nothing but a `locked` flag, so there is nothing to peek at in DevTools.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const gate = await getLessonGate(id, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const assignment = await prisma.assignment.findUnique({ where: { lessonId: id } });
    const questions = parseQuestions(assignment?.questions);
    // "Hints" here = the SECRET answer key. The question's own `hint` (D-420) is
    // public and travels with the config — never add it to this filter/payload.
    const withHints = (questions ?? []).filter((q) => q.sample || q.explanation);
    if (!assignment || withHints.length === 0) {
      return jsonOk({ available: false, locked: true, hints: [] });
    }

    // A teacher never submits, so skip the lookup rather than let it decide.
    const submission = gate.isOwnerOrAdmin
      ? null
      : await prisma.submission.findUnique({
          where: { assignmentId_userId: { assignmentId: assignment.id, userId: user.id } },
          select: { id: true },
        });

    const unlocked = hintsUnlocked({
      isTeacher: gate.isOwnerOrAdmin,
      hasSubmission: !!submission,
      dueAt: resolveDueAt(assignment.dueAt, gate.lessonOverride),
      allowLate: assignment.allowLate,
      now: new Date(),
    });

    if (!unlocked) return jsonOk({ available: true, locked: true, hints: [] });

    return jsonOk({
      available: true,
      locked: false,
      hints: withHints.map((q) => ({
        questionId: q.id,
        prompt: q.prompt,
        sample: q.sample ?? null,
        explanation: q.explanation ?? null,
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/assignment/hints", req);
  }
}
