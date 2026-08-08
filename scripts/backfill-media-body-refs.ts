/**
 * Backfill một lần: dựng `media_body_refs` cho dữ liệu đã có, và đóng dấu
 * `MediaAsset.usageKey` cho row cũ (spec 2026-08-08 §7, pha C).
 *
 * Ba việc, theo thứ tự BẮT BUỘC:
 *   1. `MediaAsset.usageKey` — phải trước, vì bước 2/3 nối `assetId` bằng cột này.
 *   2. Bài học: 1 R2 GET/bài, dựng ref BODY + QUIZ, rồi đóng dấu `bodyIndexedAt`.
 *   3. Câu hỏi ngân hàng: DB-only, dựng ref BANK, đóng dấu `indexedAt`.
 *
 * Idempotent và RESUME được: chỉ soi row còn `bodyIndexedAt` / `indexedAt = null`,
 * nên chạy lại là tiếp đúng chỗ dở. Chạy nhiều lần vô hại.
 *
 *   npm run db:backfill:media-refs -- --dry-run     # chỉ log, không ghi gì
 *   npm run db:backfill:media-refs -- --limit=500   # cắt lô
 *   npm run db:backfill:media-refs
 *
 * Cờ `--conditions=react-server` (xem package.json) vô hiệu hoá `server-only`
 * trong helper R2 để chạy được dưới tsx.
 */
import { collectBodyMediaUrls, collectQuestionMediaUrls, toUsageKeys } from "@/lib/media-ref-keys";
import { mediaUsageKey } from "@/lib/media-usage-key";

export interface LessonPlan {
  bodyKeys: string[];
  quizKeys: string[];
  /**
   * Có được phép đóng dấu `bodyIndexedAt` không.
   *
   * `false` khi thân TỒN TẠI nhưng không parse được: coi là 0 ref thì được, nhưng
   * KHÔNG được khai "đã soi hết" (bất biến #5 — chưa chứng minh được thì đừng
   * nói 0). Object KHÔNG tồn tại thì KHÁC: `getObjectText` chỉ trả null cho
   * `NoSuchKey` và ném với mọi lỗi S3 khác, nên "không có object" đúng là "bài
   * học không có thân" — một sự thật chứng minh được, nên vẫn đóng dấu.
   */
  stamp: boolean;
}

export function planLessonRefs(input: {
  body: string | null;
  bodyMissing: boolean;
  questions: unknown[];
}): LessonPlan {
  // Khoá quiz rút từ DB nên luôn tính được, kể cả khi thân bài hỏng — hai nguồn
  // độc lập, đừng để cái này chặn cái kia.
  const quizKeys = toUsageKeys(collectQuestionMediaUrls(input.questions));
  if (input.bodyMissing || input.body === null) {
    return { bodyKeys: [], quizKeys, stamp: input.bodyMissing };
  }
  let doc: unknown;
  try {
    doc = JSON.parse(input.body);
  } catch {
    return { bodyKeys: [], quizKeys, stamp: false };
  }
  return { bodyKeys: toUsageKeys(collectBodyMediaUrls(doc)), quizKeys, stamp: true };
}

/* v8 ignore start -- đường CLI: chỉ chạy khi gọi script trực tiếp, không chạy
   trong test (phần thuần đã tách ra `planLessonRefs` ở trên). */

/**
 * Client tối thiểu mà `writeRefs` cần — script dựng client riêng, không dùng
 * singleton `@/lib/prisma`.
 *
 * Viết bằng cú pháp PHƯƠNG THỨC (`deleteMany(a: unknown)`), KHÔNG phải thuộc tính
 * kiểu hàm (`deleteMany: (a: unknown) => …`): với `strictFunctionTypes`, thuộc
 * tính kiểu hàm kiểm tra tham số theo kiểu nghịch biến, nên `PrismaClient` thật
 * (tham số hẹp, có kiểu) sẽ KHÔNG gán được vào `unknown`. Cú pháp phương thức
 * kiểm tra hai chiều, đúng thứ cần ở đây.
 */
interface RefWriter {
  mediaBodyRef: {
    deleteMany(a: unknown): Promise<unknown>;
    createMany(a: unknown): Promise<unknown>;
  };
  mediaAsset: {
    findMany(a: unknown): Promise<{ id: string; usageKey: string | null }[]>;
  };
}

/**
 * Ghi thẳng, không qua `syncBodyMediaRefs`: hàm kia là `server-only` và bám vào
 * singleton `@/lib/prisma`, còn script này dựng client riêng từ `DATABASE_URL`.
 */
async function writeRefs(
  db: RefWriter,
  where: Record<string, string>,
  keys: string[],
): Promise<void> {
  const assets = keys.length
    ? await db.mediaAsset.findMany({
        where: { usageKey: { in: keys } },
        select: { id: true, usageKey: true },
      })
    : [];
  const byKey = new Map<string, string>();
  for (const a of assets) if (a.usageKey) byKey.set(a.usageKey, a.id);

  await db.mediaBodyRef.deleteMany({ where });
  if (keys.length) {
    await db.mediaBodyRef.createMany({
      data: keys.map((usageKey) => ({ ...where, usageKey, assetId: byKey.get(usageKey) ?? null })),
    });
  }
}

function invokedDirectly(): boolean {
  const entry = process.argv[1]?.replace(/\\/g, "/") ?? "";
  return entry.includes("scripts/backfill-media-body-refs");
}

async function main() {
  const { config: loadEnv } = await import("dotenv");
  loadEnv({ path: ".env.local" });
  loadEnv();

  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { PrismaClient } = await import("@prisma/client");
  const { getObjectText } = await import("@/utils/cloudflare-bucket");
  const { lessonContentKey } = await import("@/utils/lesson-content");

  const dryRun = process.argv.includes("--dry-run");
  const limitArg = process.argv.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? Number(limitArg.split("=")[1]) : undefined;
  const log = (msg: string) => console.log(`${dryRun ? "[dry-run] " : ""}${msg}`);

  const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter });

  try {
    // ── 1. MediaAsset.usageKey ────────────────────────────────────────────────
    const assets = await prisma.mediaAsset.findMany({
      where: { usageKey: null, url: { not: null } },
      select: { id: true, url: true },
    });
    let keyed = 0;
    for (const a of assets) {
      const key = mediaUsageKey(a.url);
      if (!key) continue;
      if (!dryRun) await prisma.mediaAsset.update({ where: { id: a.id }, data: { usageKey: key } });
      keyed += 1;
    }
    log(`MediaAsset: ${keyed}/${assets.length} row đóng dấu usageKey`);

    // ── 2. Bài học (1 R2 GET mỗi bài) ─────────────────────────────────────────
    const lessons = await prisma.lesson.findMany({
      where: { bodyIndexedAt: null },
      select: {
        id: true,
        module: { select: { courseId: true } },
        quiz: { select: { questions: { select: { data: true } } } },
      },
      ...(limit ? { take: limit } : {}),
    });
    log(`Lesson: ${lessons.length} bài chưa index`);

    let stamped = 0;
    const skippedIds: string[] = [];
    for (const lesson of lessons) {
      const courseId = lesson.module?.courseId;
      if (!courseId) continue;
      const raw = await getObjectText(lessonContentKey(courseId, lesson.id));
      const plan = planLessonRefs({
        body: raw,
        bodyMissing: raw === null,
        questions: (lesson.quiz?.questions ?? []).map((q) => ({ data: q.data })),
      });
      if (!plan.stamp) {
        skippedIds.push(lesson.id);
        log(`  BỎ QUA ${lesson.id}: thân tồn tại nhưng không phải JSON — KHÔNG đóng dấu`);
        continue;
      }
      if (!dryRun) {
        await writeRefs(prisma, { lessonId: lesson.id, source: "BODY" }, plan.bodyKeys);
        await writeRefs(prisma, { lessonId: lesson.id, source: "QUIZ" }, plan.quizKeys);
        await prisma.lesson.update({
          where: { id: lesson.id },
          data: { bodyIndexedAt: new Date() },
        });
      }
      stamped += 1;
    }
    log(`Lesson: ${stamped} đóng dấu, ${skippedIds.length} bỏ qua (thân hỏng)`);
    if (skippedIds.length) {
      // Cầu chì của những bài này CỐ Ý ở nguyên trạng thái mở — đừng ép đóng dấu.
      log(`  id bị bỏ qua: ${skippedIds.join(", ")}`);
    }

    // ── 3. Câu hỏi ngân hàng (DB-only, không R2) ──────────────────────────────
    const bank = await prisma.bankQuestion.findMany({
      where: { indexedAt: null },
      select: { id: true, data: true },
      ...(limit ? { take: limit } : {}),
    });
    for (const b of bank) {
      if (dryRun) continue;
      await writeRefs(
        prisma,
        { bankQuestionId: b.id, source: "BANK" },
        toUsageKeys(collectQuestionMediaUrls([{ data: b.data }])),
      );
      await prisma.bankQuestion.update({ where: { id: b.id }, data: { indexedAt: new Date() } });
    }
    log(`BankQuestion: ${bank.length} row index`);

    log("Xong.");
  } finally {
    await prisma.$disconnect();
  }
}

if (invokedDirectly()) {
  void main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

/* v8 ignore stop */
