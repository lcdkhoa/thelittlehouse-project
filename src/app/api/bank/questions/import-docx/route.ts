import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { requireWithin } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { withFeature } from "@/lib/with-feature";
import { parseDocxQuiz } from "@/lib/docx-quiz-parser";
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectQuestionMediaUrls } from "@/lib/media-ref-keys";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// ─── POST /api/bank/questions/import-docx ─────────────────────────────────────
// Parse a .docx test and persist the questions straight into the teacher's bank
// (unlike the quiz import, which returns a review draft). Reuses the shared docx
// parser + the quiz_import_docx gate; the bank-size cap applies to the whole
// batch (over → FEATURE_LOCKED upsell).
export const POST = withFeature(FEATURES.QUIZ_IMPORT_DOCX, async (req: NextRequest) => {
  const user = await requireAuth(req);
  await requirePermission(req, "create", "bank_question", { ownerId: user.id });

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return jsonError(400, "Missing 'file' field");
  if (file.size === 0) return jsonError(400, "The uploaded file is empty");
  if (file.size > MAX_BYTES) return jsonError(413, "File is too large (max 5 MB)");

  const isDocxName = file.name.toLowerCase().endsWith(".docx");
  const isDocxMime = file.type === DOCX_MIME || file.type === "";
  if (!isDocxName || !isDocxMime) return jsonError(415, "Only .docx files are supported");

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    return jsonError(415, "The file is not a valid .docx document");
  }

  let parsed;
  try {
    parsed = await parseDocxQuiz(buffer);
  } catch {
    return jsonError(422, "Could not read this .docx file");
  }
  if (parsed.questions.length === 0) {
    return jsonError(422, "No questions were found in this document");
  }

  // Batch cap: (used + N) must fit the plan limit. `used + N - 1 >= limit`
  // ⇔ `used + N > limit`, so this rejects the whole batch with FEATURE_LOCKED.
  const used = await prisma.bankQuestion.count({ where: { ownerId: user.id } });
  await requireWithin(req, FEATURES.QUESTION_BANK_SIZE, used + parsed.questions.length - 1);

  const created = await prisma.$transaction(
    async (tx) => {
      return Promise.all(
        parsed.questions.map((q) =>
          tx.bankQuestion.create({
            data: {
              ownerId: user.id,
              prompt: q.prompt,
              type: q.type,
              explanation: q.explanation || null,
              points: q.points,
              data: q.data ? (q.data as Prisma.InputJsonValue) : Prisma.JsonNull,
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
    { timeout: 15000 },
  );

  // Index media JSONB của row vừa nhập (spec §7, pha C), rồi hạ cầu chì.
  for (const row of created) {
    await syncBodyMediaRefs(
      { source: "BANK", bankQuestionId: row.id },
      collectQuestionMediaUrls([row]),
    );
  }
  await prisma.bankQuestion.updateMany({
    where: { id: { in: created.map((r) => r.id) } },
    data: { indexedAt: new Date() },
  });

  return jsonOk({ count: parsed.questions.length, warnings: parsed.warnings });
});
