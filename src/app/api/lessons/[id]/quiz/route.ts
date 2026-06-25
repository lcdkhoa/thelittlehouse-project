import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { quizSchema } from "@/lib/validation";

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
    const ctx = await getAuthContext(req);
    const gate = await getLessonGate(id, ctx.user);
    if (!gate) return jsonError(404, "Lesson not found");
    if (!gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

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

    let userProgress = null;
    if (ctx.user) {
      userProgress = await prisma.lessonProgress.findUnique({
        where: { userId_lessonId: { userId: ctx.user.id, lessonId: id } },
        select: { status: true, score: true, completedAt: true },
      });
    }

    const responseData = {
      ...quiz,
      userProgress,
    };

    if (gate.isOwnerOrAdmin) return jsonOk(responseData);

    // Strip the answer key for learners.
    return jsonOk({
      ...responseData,
      questions: quiz.questions.map((q) => ({
        ...q,
        explanation: null,
        options: q.options.map(({ isCorrect: _omit, ...o }) => o),
      })),
    });
  } catch (error) {
    return handleApiError(error, "GET /api/lessons/[id]/quiz");
  }
}

// ─── PUT /api/lessons/[id]/quiz ───────────────────────────────────────────────
// Owner/admin replace the whole quiz (questions + options) in one transaction.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "quiz", { ownerId: ctx.ownerId });
    const data = quizSchema.parse(await req.json());

    await prisma.$transaction(
      async (tx) => {
        const quiz = await tx.quiz.upsert({
          where: { lessonId: id },
          update: { passingScore: data.passingScore, required: data.required },
          create: { lessonId: id, passingScore: data.passingScore, required: data.required },
        });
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
                points: q.points,
                sortOrder: qi,
                atSeconds: q.atSeconds ?? null,
                options: {
                  create: q.options.map((o, oi) => ({
                    text: o.text,
                    isCorrect: o.isCorrect,
                    sortOrder: oi,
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
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "quiz", { ownerId: ctx.ownerId });
    await prisma.quiz.deleteMany({ where: { lessonId: id } });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/lessons/[id]/quiz");
  }
}
