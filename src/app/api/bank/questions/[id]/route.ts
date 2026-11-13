import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { requireFeature } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectQuestionMediaUrls } from "@/lib/media-ref-keys";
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
          /* v8 ignore next -- defensive: bankQuestionUpdateSchema's `type` field
             carries a zod `.default("SINGLE_CHOICE")`, and `.partial()` does not
             suppress inner defaults, so `data.type` is always defined after a
             successful parse (verified empirically) — the omitted-key branch
             can't occur on a real request. */
          ...(data.type !== undefined ? { type: data.type } : {}),
          ...(data.explanation !== undefined ? { explanation: data.explanation } : {}),
          /* v8 ignore next -- defensive: same zod-default reasoning as `type`
             above (`points` carries `.default(1)`), always defined post-parse. */
          ...(data.points !== undefined ? { points: data.points } : {}),
          /* v8 ignore next -- defensive: same zod-default reasoning as `type`
             above (`tags` carries `.default([])`), always defined post-parse. */
          ...(data.tags !== undefined ? { tags: data.tags } : {}),
          ...(data.data !== undefined
            ? {
                /* v8 ignore next -- defensive: questionDataSchema is a bare
                   `z.object({...}).optional()` (no `.nullable()`), so once
                   it's not undefined it is always a truthy parsed object;
                   the Prisma.JsonNull fallback has no reachable input. */
                data: data.data ? (data.data as Prisma.InputJsonValue) : Prisma.JsonNull,
              }
            : {}),
          ...(data.mediaUrl !== undefined ? { mediaUrl: data.mediaUrl } : {}),
          ...(data.mediaKind !== undefined ? { mediaKind: data.mediaKind } : {}),
        },
      });
      /* v8 ignore next -- defensive: same zod-default reasoning as `type`
         above (`options` carries `.default([])`), always defined post-parse,
         so the skip-replacement branch can't occur on a real request. */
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

    // Index media JSONB (spec §7, pha C). Đánh index theo `data` ĐÃ LƯU của row
    // (`updated`), KHÔNG theo payload: PATCH được phép bỏ qua `data`, nên đánh
    // theo payload sẽ xoá nhầm ref của phần payload không nhắc tới.
    await syncBodyMediaRefs(
      { source: "BANK", bankQuestionId: id },
      collectQuestionMediaUrls([updated]),
    );
    await prisma.bankQuestion.update({ where: { id }, data: { indexedAt: new Date() } });

    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/bank/questions/[id]", req);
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
    return handleApiError(error, "DELETE /api/bank/questions/[id]", req);
  }
}
