import "server-only";
import { v2 as cloudinary } from "cloudinary";
import { findUsage, type UsageListing, type UsageViewer } from "@/lib/media-usage";
import { prisma } from "@/lib/prisma";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { deleteObject } from "@/utils/cloudflare-bucket";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/**
 * Thùng rác media (spec `2026-08-08-media-trash-and-image-usage-design.md`).
 *
 * Vì sao tồn tại: đường xoá cũ gọi thẳng `cloudinary.uploader.destroy` cho ảnh mà
 * KHÔNG có chốt 409 nào — nên xoá một ảnh là phá bài học ngay, không cảnh báo,
 * không hoàn tác. Giờ mọi lệnh xoá chỉ set `deletedAt`; bits chỉ mất ở
 * `?permanent=1` hoặc cron `media-purge`.
 */

/** Owner chốt 2026-08-08: giữ 7 ngày, cảnh báo khi còn 2 ngày (tức ngày thứ 5). */
export const TRASH_RETENTION_DAYS = 7;
export const TRASH_WARN_DAYS = 5;
/**
 * Vercel cắt function ở 300s (vercel.com/docs/functions/limitations). N lệnh gọi
 * provider tuần tự sẽ đứt giữa đường, nên purge theo lô; xử lý idempotent nên lần
 * chạy sau tiếp tục đúng chỗ dở.
 */
export const PURGE_BATCH_SIZE = 50;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ProviderBits {
  kind: "VIDEO" | "AUDIO" | "IMAGE";
  bunnyVideoId: string | null;
  url: string | null;
  providerKey: string | null;
}

export interface PurgeTarget extends ProviderBits {
  id: string;
}

/** Số ngày còn lại trước khi purge; 0 khi đã tới hạn. */
export function daysLeftBeforePurge(deletedAt: Date, now: Date = new Date()): number {
  const elapsed = (now.getTime() - deletedAt.getTime()) / DAY_MS;
  return Math.max(0, Math.ceil(TRASH_RETENTION_DAYS - elapsed));
}

/**
 * Xoá bits trên provider. Best-effort — hàm này KHÔNG ném, y như route cũ
 * (`assets/[id]/route.ts:212-214`): row DB là nguồn sự thật, và một lỗi mạng ở
 * Cloudinary không được phép làm đứt cả lượt purge của những file còn lại.
 */
export async function deleteProviderBits(asset: ProviderBits): Promise<void> {
  try {
    if (asset.kind === "VIDEO" && asset.bunnyVideoId) {
      await deleteBunnyVideo(asset.bunnyVideoId);
    } else if (asset.kind === "AUDIO" && asset.providerKey) {
      await deleteObject(asset.providerKey);
    } else if (asset.kind === "IMAGE" && asset.providerKey) {
      await cloudinary.uploader.destroy(asset.providerKey);
    }
  } catch (err) {
    console.error("[media] provider cleanup failed for", asset.providerKey, err);
  }
}

/**
 * Xoá vĩnh viễn. Trả về những nơi CÒN LẠI đang dùng để nơi gọi báo lỗ cho owner.
 *
 * Thứ tự bắt buộc: **tính ref TRƯỚC khi xoá row**. Sau khi row biến mất thì không
 * còn cách nào dựng lại danh sách nơi đang dùng, và thông báo báo-lỗ sẽ luôn rỗng
 * — một tính năng an toàn xanh vỏ.
 *
 * `viewer` quyết định phần LIỆT KÊ (spec §6) và do NƠI GỌI chọn: route dùng người
 * đang bấm, cron dùng owner sắp nhận thông báo. Phần bị ẩn vẫn được đếm trong
 * `hiddenCount` nên nơi gọi không bao giờ báo ít hơn sự thật.
 */
export async function purgeAsset(asset: PurgeTarget, viewer: UsageViewer): Promise<UsageListing> {
  const usage = await findUsage(
    { id: asset.id, kind: asset.kind, bunnyVideoId: asset.bunnyVideoId, url: asset.url },
    viewer,
  );
  await prisma.mediaAsset.delete({ where: { id: asset.id } });
  await deleteProviderBits(asset);
  return usage;
}

/**
 * Số byte đang nằm trong thùng rác của một owner — để UI hiện tách và để cổng
 * quota nói "dọn thùng rác" thay vì "nâng gói". Byte này VẪN tính vào quota
 * (`usedBytesForOwner` không lọc `deletedAt`), theo quyết định của owner: bits còn
 * tồn tại thì còn tốn tiền lưu trữ.
 */
export async function trashedBytesForOwner(ownerId: string): Promise<number> {
  const agg = await prisma.mediaAsset.aggregate({
    where: { ownerId, deletedAt: { not: null }, status: { not: "FAILED" } },
    _sum: { sizeBytes: true },
  });
  return agg._sum.sizeBytes ?? 0;
}
