import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { requireFeature } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { prisma } from "@/lib/prisma";
import { bankQuestionUpdateSchema, questionsUseChart, questionsUseMedia } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/bank/questions/[id] ───────────────────────────────────────────
// Owner/admin edit a bank question. When `options` is provided it replaces the
// whole option set. Editing a bank question never touches quizzes that copied it.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const existing = await prisma.bankQuestion.findUnique({
      where: { id },
      select: { ownerId: true },
    });
    if (!existing) return jsonError(404, "Question not found");
    await requirePermission(req, "update", "bank_question", { ownerId: existing.ownerId });

    const data = bankQuestionUpdateSchema.parse(await req.json());

    // Gate only when this edit introduces media (question/answers/pairs). Clearing
    // media (payload carries none) stays free — the module_access_lock pattern.
    if (questionsUseMedia([{ mediaUrl: data.mediaUrl, options: data.options, data: data.data }]))
      await requireFeature(req, FEATURES.QUIZ_MEDIA);

    // Interactive chart questions are Ultra (interactive_chart, D-141). Gate
    // when this edit sets/keeps type CHART in the payload.
    if (data.type !== undefined && questionsUseChart([{ type: data.type }]))
      await requireFeature(req, FEATURES.INTERACTIVE_CHART);

    const updated = await prisma.$transaction(async (tx) => {
      const q = await tx.bankQuestion.update({
        where: { id },
        data: {
          ...(data.prompt !== undefined ? { prompt: data.prompt } : {}),
          ...(data.type !== undefined ? { type: data.type } : {}),
          ...(data.explanation !== undefined ? { explanation: data.explanation } : {}),
          ...(data.points !== undefined ? { points: data.points } : {}),
          ...(data.tags !== undefined ? { tags: data.tags } : {}),
          ...(data.data !== undefined
            ? { data: data.data ? (data.data as Prisma.InputJsonValue) : Prisma.JsonNull }
            : {}),
          ...(data.mediaUrl !== undefined ? { mediaUrl: data.mediaUrl } : {}),
          ...(data.mediaKind !== undefined ? { mediaKind: data.mediaKind } : {}),
        },
      });
      if (data.options !== undefined) {
        await tx.bankQuestionOption.deleteMany({ where: { bankQuestionId: id } });
        await tx.bankQuestionOption.createMany({
          data: data.options.map((o, i) => ({
            bankQuestionId: id,
            text: o.text,
            isCorrect: o.isCorrect,
            sortOrder: i,
            mediaUrl: o.mediaUrl ?? null,
            mediaKind: o.mediaKind ?? null,
          })),
        });
      }
      return q;
    });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/bank/questions/[id]");
  }
}

// ─── DELETE /api/bank/questions/[id] ──────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const existing = await prisma.bankQuestion.findUnique({
      where: { id },
      select: { ownerId: true },
    });
    if (!existing) return jsonError(404, "Question not found");
    await requirePermission(req, "delete", "bank_question", { ownerId: existing.ownerId });
    await prisma.bankQuestion.delete({ where: { id } });
    return jsonOk({ ok: true });
  } catch (error) {
    return handleApiError(error, "DELETE /api/bank/questions/[id]");
  }
}
