/**
 * Đóng dấu READY cho asset AUDIO cũ đang kẹt `UPLOADING` (D-394).
 *
 * Vì sao có việc này: audio đi thẳng lên R2 bằng presigned PUT và trước đây KHÔNG có
 * bước báo lại, nên row không bao giờ rời `UPLOADING`. Đo 2026-08-19 trên production:
 * 3/3 asset AUDIO đang kẹt như vậy. Từ nay `POST /api/media/assets/[id]/complete` lo
 * việc đó cho tệp mới; script này dọn tệp cũ.
 *
 * Chỉ đóng dấu khi `objectExists` xác nhận bits có thật trong R2 — trạng thái phải dựa
 * trên bằng chứng, không dựa trên suy đoán.
 *
 * `durationSec` CỐ Ý không được đoán: server không có bộ giải mã, và một con số bịa ra
 * sẽ trực tiếp làm sai phép kế toán hạn mức ASR. Nó được điền khi tệp chạy ASR
 * (`transcription_info.duration`) hoặc khi giáo viên upload lại.
 *
 * Chạy: npm run db:backfill:audio-ready
 */

/* v8 ignore start -- `main()` là I/O thuần; phần quyết định nằm ở `decideAudioReady` */

export type AudioReadyDecision =
  { ready: true } | { ready: false; reason: "missing-handle" | "no-object" };

/**
 * Quyết định thuần cho MỘT row. Tách ra khỏi `main()` để test được mà không cần DB
 * lẫn R2 — cùng khuôn `planLessonRefs` của `backfill-media-body-refs.ts`.
 *
 * Thiếu `providerKey` hoặc `url` nghĩa là row không mang đủ handle để chứng minh bất
 * cứ điều gì: `providerKey` là thứ hỏi R2, `url` là thứ mọi bài học/câu hỏi trỏ vào.
 */
export function decideAudioReady(input: {
  providerKey: string | null;
  url: string | null;
  objectPresent: boolean;
}): AudioReadyDecision {
  if (!input.providerKey || !input.url) return { ready: false, reason: "missing-handle" };
  if (!input.objectPresent) return { ready: false, reason: "no-object" };
  return { ready: true };
}

function invokedDirectly(): boolean {
  const entry = process.argv[1]?.replace(/\\/g, "/") ?? "";
  return entry.includes("scripts/backfill-audio-ready");
}

async function main() {
  const { config: loadEnv } = await import("dotenv");
  loadEnv({ path: ".env.local" });
  loadEnv();

  const { prisma } = await import("@/lib/prisma");
  const { objectExists } = await import("@/utils/cloudflare-bucket");

  try {
    const rows = await prisma.mediaAsset.findMany({
      where: { kind: "AUDIO", status: "UPLOADING", deletedAt: null },
      select: { id: true, name: true, providerKey: true, url: true },
    });
    console.log(`Tìm thấy ${rows.length} asset AUDIO đang kẹt UPLOADING.`);

    let fixed = 0;
    for (const row of rows) {
      const objectPresent = row.providerKey ? await objectExists(row.providerKey) : false;
      const decision = decideAudioReady({ ...row, objectPresent });
      if (!decision.ready) {
        console.log(`  bỏ qua ${row.id} (${row.name}): ${decision.reason}`);
        continue;
      }
      await prisma.mediaAsset.update({ where: { id: row.id }, data: { status: "READY" } });
      fixed += 1;
      console.log(`  ✓ READY ${row.id} (${row.name})`);
    }
    console.log(`Xong: ${fixed}/${rows.length} đóng dấu READY.`);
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
