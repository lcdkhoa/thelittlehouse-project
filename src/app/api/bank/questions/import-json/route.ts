import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getLimit, requireFeature, requireWithin } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { withFeature } from "@/lib/with-feature";
import { parseJsonQuiz, readJsonUpload } from "@/lib/json-quiz-import";
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectQuestionMediaUrls } from "@/lib/media-ref-keys";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/bank/questions/import-json ─────────────────────────────────────
// Two-phase JSON import into the teacher's bank (D-248):
//   commit=false (default) → parse + run the gates, write NOTHING, return the
//                            report the preview dialog renders;
//   commit=true            → re-parse (the server, never the client, decides
//                            what is valid) and persist in one transaction.
// Reuses the quiz_import_docx gate — JSON import is the same capability as the
// Word import, so no new registry key. The bank-size cap applies to the whole
// batch, and quiz_media is required when any question carries media.
export const POST = withFeature(FEATURES.QUIZ_IMPORT_DOCX, async (req: NextRequest) => {
  const user = await requireAuth(req);
  await requirePermission(req, "create", "bank_question", { ownerId: user.id });

  const form = await req.formData();
  const commit = form.get("commit") === "true";
  const text = await readJsonUpload(form);
  const report = parseJsonQuiz(text);
  const valid = report.questions;

  const used = await prisma.bankQuestion.count({ where: { ownerId: user.id } });
  const limit = await getLimit(req, FEATURES.QUESTION_BANK_SIZE);

  // Batch cap: (used + N) must fit the plan limit. `used + N - 1 >= limit`
  // ⇔ `used + N > limit`, so this rejects the whole batch with FEATURE_LOCKED.
  if (valid.length > 0) {
    await requireWithin(req, FEATURES.QUESTION_BANK_SIZE, used + valid.length - 1);
  }

  // Image/video/audio on a question is premium+ (quiz_media). Actor-scoped here,
  // matching POST /api/bank/questions — a bank is personal to its owner.
  const usesMedia = valid.some((q) => q.mediaUrl !== null);
  if (usesMedia) await requireFeature(req, FEATURES.QUIZ_MEDIA);

  if (!commit) {
    return jsonOk({
      total: report.total,
      validCount: valid.length,
      usesMedia,
      errors: report.errors,
      warnings: report.warnings,
      bankUsed: used,
      bankLimit: limit,
    });
  }

  if (valid.length === 0) return jsonError(422, "NO_VALID_QUESTIONS");

  const created = await prisma.$transaction(
    async (tx) => {
      return Promise.all(
        valid.map((q) =>
          tx.bankQuestion.create({
            data: {
              ownerId: user.id,
              prompt: q.prompt,
              type: q.type,
              explanation: q.explanation,
              points: q.points,
              tags: q.tags,
              mediaUrl: q.mediaUrl,
              mediaKind: q.mediaKind,
              options: {
                create: q.options.map((o, i) => ({
                  text: o.text,
                  isCorrect: o.isCorrect,
                  sortOrder: i,
                })),
              },
            },
          }),
        ),
      );
    },
    { timeout: 30000 },
  );

  // Index media JSONB (spec §7, pha C). Đường này hiện KHÔNG ghi `data`, nên
  // thực tế không có ổ JSONB nào và `syncBodyMediaRefs` no-op — gọi vẫn đúng và
  // cố ý: thêm `data` vào import sau này thì index tự đi theo, không phải nhớ.
  for (const row of created) {
    await syncBodyMediaRefs(
      { source: "BANK", bankQuestionId: row.id },
      collectQuestionMediaUrls([row]),
    );
  }
  // Cầu chì: một lô nhập để `indexedAt = null` sẽ làm cả thư viện media của giáo
  // viên rơi về nhãn "Không xác định" cho tới khi backfill chạy.
  await prisma.bankQuestion.updateMany({
    where: { id: { in: created.map((r) => r.id) } },
    data: { indexedAt: new Date() },
  });

  return jsonOk({ count: valid.length });
});
