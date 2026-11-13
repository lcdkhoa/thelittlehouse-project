import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { requireFeature, requireWithin } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectQuestionMediaUrls } from "@/lib/media-ref-keys";
import { prisma } from "@/lib/prisma";
import {
  bankListQuerySchema,
  bankQuestionCreateSchema,
  questionsUseChart,
  questionsUseMedia,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Chỉ những nhóm multi-select mới được gộp key lặp thành CSV. */
const MULTI_VALUE_PARAMS = new Set(["tag", "type"]);

/**
 * `URLSearchParams` → object phẳng cho zod, gộp key lặp lại thành CSV cho các
 * nhóm multi-select. `csvEnum`/`csvString` vốn đã tách CSV, nên `?tag=a,b&tag=c`
 * và `?tag=a&tag=b` cho cùng kết quả.
 *
 * Cố ý KHÔNG gộp `page`/`pageSize`/`q`: gộp `?page=1&page=2` thành `"1,2"` sẽ làm
 * `z.coerce.number()` ra NaN ⇒ 400, trong khi hành vi cũ vẫn hiện được danh sách —
 * đúng tinh thần §6.2.
 *
 * ⚠️ Với các key đó phải lấy giá trị **CUỐI** (`.at(-1)`), KHÔNG dùng `sp.get()`:
 * `URLSearchParams.get()` trả giá trị ĐẦU còn `Object.fromEntries(sp)` — thứ hàm
 * này thay thế — trả giá trị CUỐI. Dùng `get()` là âm thầm đổi ngữ nghĩa
 * `?page=1&page=2` từ 2 thành 1.
 */
function collapseRepeatedParams(sp: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of new Set(sp.keys())) {
    const values = sp.getAll(key);
    out[key] = MULTI_VALUE_PARAMS.has(key) ? values.join(",") : (values.at(-1) ?? "");
  }
  return out;
}

// ─── GET /api/bank/questions ──────────────────────────────────────────────────
// The caller's own question bank, filtered (q/tag/type) + paginated. A bank is
// personal to its owner, so this is always scoped to the requesting user.
// Facet tags are computed on owner scope BEFORE user filters (§5.11).
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    // `Object.fromEntries` chỉ giữ giá trị CUỐI của một key lặp lại, nên
    // `?tag=a&tag=b` sẽ âm thầm mất "a". Gộp lại thành CSV trước khi vào zod để
    // route này nhận cả hai dạng, đối xứng với `/api/media/assets`.
    const { q, tag, type, page, pageSize } = bankListQuerySchema.parse(
      collapseRepeatedParams(req.nextUrl.searchParams),
    );

    const scope: Prisma.BankQuestionWhereInput = { ownerId: user.id };
    const where: Prisma.BankQuestionWhereInput = {
      ...scope,
      // `.length` required — `{ in: [] }` / `{ hasSome: [] }` match 0 rows.
      ...(type?.length ? { type: { in: type } } : {}),
      ...(tag?.length ? { tags: { hasSome: tag } } : {}),
      ...(q ? { prompt: { contains: q, mode: "insensitive" } } : {}),
    };
    const [total, items, tagRows] = await Promise.all([
      prisma.bankQuestion.count({ where }),
      prisma.bankQuestion.findMany({
        where,
        include: { options: { orderBy: { sortOrder: "asc" } } },
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.bankQuestion.findMany({ where: scope, select: { tags: true } }),
    ]);
    const allTags = [...new Set(tagRows.flatMap((r) => r.tags))].sort();
    return jsonOk({ items, total, page, pageSize, facets: { tags: allTags } });
  } catch (error) {
    return handleApiError(error, "GET /api/bank/questions", req);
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
    // Index media nằm trong JSONB (spec §7, pha C). Cùng luật với quiz: CHỈ những
    // ổ JSONB, KHÔNG gồm `mediaUrl` cấp câu hỏi/option — pha B đã đếm chúng bằng
    // SQL, gom lại ở đây là đếm đôi.
    await syncBodyMediaRefs(
      { source: "BANK", bankQuestionId: created.id },
      collectQuestionMediaUrls([created]),
    );
    // Cầu chì riêng cho ngân hàng câu hỏi — cùng vai trò với `Lesson.bodyIndexedAt`.
    // Đóng dấu SAU khi index: hỏng ở bước dấu thì cầu chì vẫn mở (an toàn), đảo
    // lại thì row khai "đã soi hết" mà chưa có ref nào.
    await prisma.bankQuestion.update({
      where: { id: created.id },
      data: { indexedAt: new Date() },
    });

    return jsonOk(created, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/bank/questions", req);
  }
}
