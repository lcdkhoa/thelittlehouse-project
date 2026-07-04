import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { requireFeature, requireWithin } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { prisma } from "@/lib/prisma";
import {
  bankListQuerySchema,
  bankQuestionCreateSchema,
  questionsUseChart,
  questionsUseMedia,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/bank/questions ──────────────────────────────────────────────────
// The caller's own question bank, filtered (q/tag/type) + paginated. A bank is
// personal to its owner, so this is always scoped to the requesting user.
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { q, tag, type, page, pageSize } = bankListQuerySchema.parse(
      Object.fromEntries(req.nextUrl.searchParams),
    );

    const where: Prisma.BankQuestionWhereInput = {
      ownerId: user.id,
      ...(type ? { type } : {}),
      ...(tag ? { tags: { has: tag } } : {}),
      ...(q ? { prompt: { contains: q, mode: "insensitive" } } : {}),
    };
    const [total, items] = await Promise.all([
      prisma.bankQuestion.count({ where }),
      prisma.bankQuestion.findMany({
        where,
        include: { options: { orderBy: { sortOrder: "asc" } } },
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return jsonOk({ items, total, page, pageSize });
  } catch (error) {
    return handleApiError(error, "GET /api/bank/questions");
  }
}

// ─── POST /api/bank/questions ─────────────────────────────────────────────────
// Create one bank question (teacher/admin). Capped by the owner's plan
// (question_bank_size) — over the limit → FEATURE_LOCKED.
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await requirePermission(req, "create", "bank_question", { ownerId: user.id });
    const data = bankQuestionCreateSchema.parse(await req.json());

    const used = await prisma.bankQuestion.count({ where: { ownerId: user.id } });
    await requireWithin(req, FEATURES.QUESTION_BANK_SIZE, used);

    // Image/video on the question/answers is premium+ (quiz_media). Only gate
    // when media is present.
    if (questionsUseMedia([data])) await requireFeature(req, FEATURES.QUIZ_MEDIA);

    // Interactive chart questions are Ultra (interactive_chart, D-141).
    if (questionsUseChart([data])) await requireFeature(req, FEATURES.INTERACTIVE_CHART);

    const created = await prisma.bankQuestion.create({
      data: {
        ownerId: user.id,
        prompt: data.prompt,
        type: data.type,
        explanation: data.explanation,
        points: data.points,
        tags: data.tags,
        data: data.data ? (data.data as Prisma.InputJsonValue) : Prisma.JsonNull,
        mediaUrl: data.mediaUrl ?? null,
        mediaKind: data.mediaKind ?? null,
        options: {
          create: data.options.map((o, i) => ({
            text: o.text,
            isCorrect: o.isCorrect,
            sortOrder: i,
            mediaUrl: o.mediaUrl ?? null,
            mediaKind: o.mediaKind ?? null,
          })),
        },
      },
      include: { options: { orderBy: { sortOrder: "asc" } } },
    });
    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/bank/questions");
  }
}
