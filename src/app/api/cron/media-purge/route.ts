import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { withCronRun } from "@/lib/cron/with-cron-run";
import {
  PURGE_BATCH_SIZE,
  TRASH_RETENTION_DAYS,
  TRASH_WARN_DAYS,
  purgeAsset,
} from "@/lib/media-trash";
import type { UsageRef } from "@/lib/media-usage";
import { createTransactionalNotification } from "@/lib/notifications";
import { reportError } from "@/lib/observability";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Bao nhiêu tên tệp liệt kê thẳng trong thông báo trước khi cắt bằng "…". */
const NAMES_IN_BODY = 5;

// ─── GET /api/cron/media-purge ────────────────────────────────────────────────
// Scheduled by Oracle host crontab (deploy/crontab.oracle, 0 5 * * *). Ba bước: cảnh báo → purge theo lô → báo
// lỗ. Auth theo đúng mẫu cron/notifications-cleanup: thiếu CRON_SECRET ⇒ 401,
// không bao giờ để một endpoint xoá vĩnh viễn mở.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) return jsonError(401, "Unauthorized");

  return withCronRun("media-purge", async () => {
    try {
      let failed = 0;
      const now = new Date();
      // Asset mồ côi (`ownerId` null — schema cho phép) không có ai để cảnh báo,
      // nên purge tự động ở đó là xoá im lặng không người giám sát. Chỉ admin
      // `?permanent=1` dọn được chúng.
      const notOrphan = { not: null } as const;

      // ── 1. Cảnh báo: còn 2 ngày (tức đã ở thùng rác >= 5 ngày) ──
      const toWarn = await prisma.mediaAsset.findMany({
        where: {
          ownerId: notOrphan,
          purgeWarnedAt: null,
          deletedAt: { not: null, lte: new Date(now.getTime() - TRASH_WARN_DAYS * DAY_MS) },
        },
        select: { id: true, ownerId: true, name: true },
        take: PURGE_BATCH_SIZE,
      });

      const byOwner = new Map<string, string[]>();
      for (const a of toWarn) {
        const ownerId = a.ownerId as string;
        const list = byOwner.get(ownerId) ?? [];
        list.push(a.name);
        byOwner.set(ownerId, list);
      }
      for (const [ownerId, names] of byOwner) {
        // Một thông báo GỘP cho mỗi owner — không phải mỗi tệp một cái, nếu không
        // một lượt dọn 40 tệp sẽ chôn vùi chuông thông báo của họ.
        const shown = names.slice(0, NAMES_IN_BODY).join(", ");
        const daysLeft = TRASH_RETENTION_DAYS - TRASH_WARN_DAYS;
        try {
          await createTransactionalNotification({
            userId: ownerId,
            title: "Thùng rác media sắp được dọn",
            body:
              `${names.length} tệp trong thùng rác sẽ bị xoá vĩnh viễn sau ${daysLeft} ngày: ` +
              `${shown}${names.length > NAMES_IN_BODY ? "…" : ""}. Khôi phục ngay nếu bạn vẫn cần.`,
            ctaUrl: "/teach/multimedia",
          });
        } catch (err) {
          // Thông báo hỏng không được phép chặn lượt dọn của những owner còn lại.
          console.error("[media-purge] warn notification failed for", ownerId, err);
          reportError(err, { source: "cron", level: "warn", route: "media-purge" });
          failed += 1;
        }
      }
      if (toWarn.length) {
        await prisma.mediaAsset.updateMany({
          where: { id: { in: toWarn.map((a) => a.id) } },
          data: { purgeWarnedAt: now },
        });
      }

      // ── 2. Purge: quá 7 ngày VÀ đã cảnh báo >= 24h ──
      // Điều kiện thứ hai chống kịch bản cron chết vài ngày rồi chạy bù: nếu
      // không, một lần chạy sẽ vừa cảnh báo vừa xoá và cảnh báo thành vô nghĩa.
      const toPurge = await prisma.mediaAsset.findMany({
        where: {
          ownerId: notOrphan,
          deletedAt: { not: null, lte: new Date(now.getTime() - TRASH_RETENTION_DAYS * DAY_MS) },
          purgeWarnedAt: { not: null, lte: new Date(now.getTime() - DAY_MS) },
        },
        select: {
          id: true,
          ownerId: true,
          name: true,
          kind: true,
          bunnyVideoId: true,
          url: true,
          providerKey: true,
        },
        take: PURGE_BATCH_SIZE,
      });

      let purged = 0;
      let reported = 0;
      for (const a of toPurge) {
        let refs: UsageRef[];
        let hiddenCount: number;
        try {
          // Người nhận thông báo là OWNER ⇒ chỉ nêu tên những nơi họ xem được; phần
          // còn lại (khoá học của người khác sau restore, tin nhắn thảo luận) gộp
          // thành "và n nơi khác".
          ({ refs, hiddenCount } = await purgeAsset(
            {
              id: a.id,
              kind: a.kind,
              bunnyVideoId: a.bunnyVideoId,
              url: a.url,
              providerKey: a.providerKey,
            },
            { userId: a.ownerId as string, isAdmin: false },
          ));
        } catch (err) {
          // Một row hỏng (FK lạ, DB chớp) không được phép làm cả lô đứt: lượt chạy
          // sau sẽ gặp lại nó vì điều kiện lọc là idempotent.
          console.error("[media-purge] purge failed for", a.id, err);
          reportError(err, { source: "cron", level: "warn", route: "media-purge" });
          failed += 1;
          continue;
        }
        purged += 1;

        // ── 3. Báo lỗ ──
        // Tệp hết hạn mà VẪN đang được dùng: nội dung vừa mất một mảnh, owner phải
        // biết chính xác chỗ nào để thay. Điều kiện tính CẢ nơi bị ẩn khỏi owner —
        // nội dung vẫn hổng dù họ không xem được chỗ đó, và sau khi row biến mất
        // thì thông báo này là dấu vết cuối cùng.
        if ((refs.length || hiddenCount) && a.ownerId) {
          reported += 1;
          const names = refs.map((r) => r.label).slice(0, NAMES_IN_BODY);
          if (hiddenCount) names.push(`${hiddenCount} nơi khác`);
          const where = names.join(", ");
          try {
            await createTransactionalNotification({
              userId: a.ownerId,
              title: "Một tệp vừa bị xoá vĩnh viễn còn đang được dùng",
              body:
                `"${a.name}" đã hết ${TRASH_RETENTION_DAYS} ngày trong thùng rác và bị xoá, ` +
                `nhưng vẫn còn được dùng ở: ${where}. Hãy thay tệp khác ở những chỗ đó.`,
              ctaUrl: "/teach/multimedia",
            });
          } catch (err) {
            console.error("[media-purge] loss notification failed for", a.id, err);
            reportError(err, { source: "cron", level: "warn", route: "media-purge" });
            failed += 1;
          }
        }
      }

      return jsonOk({ warned: toWarn.length, purged, reported, failed });
    } catch (error) {
      return handleApiError(error, "GET /api/cron/media-purge", req);
    }
  });
}
