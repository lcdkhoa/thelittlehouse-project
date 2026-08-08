import "server-only";
import { prisma } from "@/lib/prisma";
import { getLimitForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { trashedBytesForOwner } from "@/lib/media-trash";

/**
 * Tổng byte media của một owner. Cộng CẢ HAI nguồn:
 *   - MediaAsset (video/audio/ảnh)
 *   - LessonAttachment (tệp tài liệu, D-329) — bảng riêng theo quyết định owner,
 *     nên PHẢI cộng tay ở đây; bỏ quên thì tệp đính kèm không tính vào quota và
 *     một giáo viên free upload PDF không giới hạn.
 * Loại FAILED khỏi MediaAsset; attachment không có trạng thái (row chỉ được tạo
 * SAU khi object đã có thật trên R2 — xem route register).
 */
export async function usedBytesForOwner(ownerId: string): Promise<number> {
  const [assets, attachments] = await Promise.all([
    prisma.mediaAsset.aggregate({
      where: { ownerId, status: { not: "FAILED" } },
      _sum: { sizeBytes: true },
    }),
    prisma.lessonAttachment.aggregate({
      where: { ownerId },
      _sum: { sizeBytes: true },
    }),
  ]);
  return (assets._sum.sizeBytes ?? 0) + (attachments._sum.sizeBytes ?? 0);
}

/**
 * Throw FeatureError (→ FEATURE_LOCKED upsell via handleApiError) when adding
 * `addBytes` would push the owner over their storage_max_mb cap. A byte-sum vs
 * cap, not the count-based requireWithin. `requiredPlan` is left null — the
 * upsell keys off `code`/`feature`, and storage isn't a single "unlock at plan X".
 */
export async function assertStorageWithin(opts: {
  ownerId: string;
  ownerTier: string | null;
  addBytes: number;
}): Promise<void> {
  const capMb = await getLimitForTier(opts.ownerTier, "storage_max_mb");
  const capBytes = capMb * 1024 * 1024;
  const used = await usedBytesForOwner(opts.ownerId);
  if (used + opts.addBytes > capBytes) {
    // Nếu số byte đang chặn họ nằm trong thùng rác của CHÍNH HỌ thì câu trả lời
    // đúng là "dọn thùng rác", không phải "trả thêm tiền" — UI rẽ theo trashedMb.
    // Chỉ hỏi ở nhánh này: hỏi mỗi lần upload là một truy vấn thừa.
    const trashedBytes = await trashedBytesForOwner(opts.ownerId);
    throw new FeatureError("storage_max_mb", null, {
      message: "Storage limit reached",
      limit: capMb,
      current: Math.round(used / (1024 * 1024)),
      trashedMb: Math.round(trashedBytes / (1024 * 1024)),
    });
  }
}
