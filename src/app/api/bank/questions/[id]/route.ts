import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { bankQuestionUpdateSchema } from "@/lib/validation";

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
