import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { runTranscription } from "@/lib/asr-run";
import { withCronRun } from "@/lib/cron/with-cron-run";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Một job coi là KẸT sau 15 phút.
 *
 * Tệp dài nhất được phép là 60 phút và mất ~124 giây ở phía Cloudflare (đo 2026-08-19),
 * nên 15 phút là biên rất rộng: nó chỉ bắt job mà TIẾN TRÌNH đã chết giữa chừng — một
 * lần deploy thay container là đủ — chứ không bắt job đang chạy chậm.
 */
const STUCK_AFTER_MS = 15 * 60 * 1000;

/** Một lượt quét không được tự biến thành cơn bão gọi Cloudflare. */
const MAX_PER_SWEEP = 3;

// GET /api/cron/asr-sweep — nhặt lại job transcript kẹt (D-394).
//
// Lịch trên host: `deploy/crontab.oracle`, mỗi 10 phút. Xác thực theo đúng khuôn
// `cron/media-purge`: thiếu `CRON_SECRET` ⇒ 401, không bao giờ để một endpoint chạy nền
// mở toang.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) return jsonError(401, "Unauthorized");

  return withCronRun("asr-sweep", async () => {
    try {
      const stuck = await prisma.mediaAsset.findMany({
        where: {
          transcriptStatus: { in: ["PENDING", "RUNNING"] },
          transcriptRequestedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) },
          deletedAt: null,
        },
        select: { id: true },
        take: MAX_PER_SWEEP,
      });

      // TUẦN TỰ, không song song: mỗi job nạp cả tệp vào bộ nhớ (tới 100 MB, base64 thêm
      // 1,33 lần). Ba job song song là ~700 MB đỉnh trên một máy 11,9 GB KHÔNG SWAP.
      //
      // `runTranscription` được viết để không bao giờ ném, nhưng vẫn bọc `catch` ở đây:
      // nếu một ngày nó đổi hợp đồng thì một job hỏng cũng không được nuốt mất phần còn lại.
      for (const row of stuck) {
        await runTranscription(row.id).catch(() => {
          /* job này đã tự ghi FAILED; lượt quét vẫn phải đi tiếp */
        });
      }

      return jsonOk({ restarted: stuck.length });
    } catch (error) {
      return handleApiError(error, "GET /api/cron/asr-sweep", req);
    }
  });
}
