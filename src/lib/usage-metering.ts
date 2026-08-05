import "server-only";
import { prisma } from "@/lib/prisma";
import { getSeatStatus } from "@/lib/class-seats";
import { getLimitForTier } from "@/lib/entitlements";
import { usedBytesForOwner } from "@/lib/media-storage";
import { FEATURES } from "@/configs/features";
import { effectiveTier } from "@/lib/subscription-core";
import {
  bytesToGb,
  estimatePlayBytes,
  nextWarnLevel,
  periodKey,
  usagePct,
  BYTES_PER_GB,
} from "@/lib/usage-metering-core";

/**
 * Server metering for the owner-facing usage dashboard: GHẾ (số học viên đang
 * ở trong các lớp MANAGED đang mở) và VIDEO BANDWIDTH (chi phí biến đổi lớn
 * nhất). Cả hai quy về CHỦ KHÓA, không bao giờ về người thao tác — hành động của
 * trợ giảng hay học viên tiêu hạn mức của chủ khóa, đúng như mọi gate theo tier
 * chủ khóa khác.
 *
 * Số học viên KHÔNG còn đo bằng cửa sổ hoạt động 30 ngày (D-272): cách đó tính
 * tiền theo VISIBILITY (ai xem khóa cũng thành tiền) trong khi mô hình đã chốt
 * là tính theo DỊCH VỤ (roster, sổ điểm, chấm bài). Nguồn duy nhất giờ là
 * `getSeatStatus` (`class-seats.ts`), và ghi danh tự do tiêu 0 ghế.
 */

/** Estimated bytes attributed to an owner in the current calendar month. */
export async function getMonthlyBandwidthBytes(
  ownerId: string,
  now: Date = new Date(),
): Promise<number> {
  const row = await prisma.ownerUsage.findUnique({
    where: { ownerId_period: { ownerId, period: periodKey(now) } },
    select: { bandwidthBytes: true },
  });
  // BigInt → Number: safe well past any realistic monthly volume (2^53 bytes
  // is 9 PB) and keeps the value JSON-serialisable for API responses.
  return row ? Number(row.bandwidthBytes) : 0;
}

export interface UsageLine {
  used: number;
  limit: number;
  pct: number;
}

export interface UsageSummary {
  /** Ghế đang dùng = học viên trong các lớp MANAGED đang mở (Đ4). */
  seats: UsageLine;
  /** Trần cho MỘT lớp (đã cộng ghế ngoại lệ nếu còn hạn). */
  perClassLimit: number;
  /** Lượt học viên trong kỳ thanh toán — CHỈ HIỂN THỊ, không chặn (Đ5). */
  periodLearners: number;
  bonusSeats: number;
  bonusExpiresAt: Date | null;
  /** Bandwidth in GB (fractional), for the current calendar month. */
  bandwidthGb: UsageLine;
  storageMb: UsageLine;
  period: string;
}

/**
 * Everything the teacher usage dashboard shows, resolved on the owner's own
 * effective tier. Read-only: never gates, never writes.
 *
 * `getSeatStatus` đọc lại hàng `User` của chủ khóa (nó cần cả `bonusSeats`) nên
 * ở đây có đúng một lượt đọc trùng. Cố ý đánh đổi: đây là màn hình báo cáo, một
 * truy vấn thừa rẻ hơn việc để hai chỗ cùng biết cách suy trần ghế.
 */
export async function getUsageSummary(
  ownerId: string,
  now: Date = new Date(),
): Promise<UsageSummary> {
  const owner = await prisma.user.findUnique({
    where: { id: ownerId },
    select: { tier: true, tierExpiresAt: true },
  });
  const tier = effectiveTier(owner?.tier, owner?.tierExpiresAt, now);

  const [seats, bandwidthBytes, storageBytes, bandwidthLimitGb, storageLimitMb] = await Promise.all(
    [
      getSeatStatus(ownerId, now),
      getMonthlyBandwidthBytes(ownerId, now),
      // Dùng usedBytesForOwner (KHÔNG tự aggregate mediaAsset) để con số hiển thị
      // luôn khớp với cổng chặn upload — assertStorageWithin cũng gọi đúng hàm này.
      // Trước D-331 chỗ này chỉ cộng mediaAsset, nên từ khi có tệp đính kèm (D-329)
      // trang Mức sử dụng báo thiếu và giáo viên bị chặn upload ở một con số khác
      // với con số họ nhìn thấy.
      usedBytesForOwner(ownerId),
      getLimitForTier(tier, FEATURES.BANDWIDTH_GB_PER_MONTH),
      getLimitForTier(tier, FEATURES.STORAGE_MAX_MB),
    ],
  );

  const usedGb = bytesToGb(bandwidthBytes);
  const usedMb = storageBytes / (1024 * 1024);

  return {
    seats: {
      used: seats.accountUsed,
      limit: seats.accountLimit,
      pct: usagePct(seats.accountUsed, seats.accountLimit),
    },
    perClassLimit: seats.perClassLimit,
    periodLearners: seats.periodLearners,
    bonusSeats: seats.bonusSeats,
    bonusExpiresAt: seats.bonusExpiresAt,
    bandwidthGb: {
      used: Math.round(usedGb * 100) / 100,
      limit: bandwidthLimitGb,
      pct: usagePct(usedGb, bandwidthLimitGb),
    },
    storageMb: {
      used: Math.round(usedMb * 100) / 100,
      limit: storageLimitMb,
      pct: usagePct(usedMb, storageLimitMb),
    },
    period: periodKey(now),
  };
}

export interface RecordPlayResult {
  /** Warning threshold newly crossed by this play, or null. */
  crossedPct: number | null;
  limitGb: number;
  usedGb: number;
}

/**
 * Attribute one video play to the owner's monthly bandwidth.
 *
 * Adds an estimate for the WHOLE clip at play start (see the model docstring —
 * it over-counts by design). Returns the warning level newly crossed so the
 * caller can notify; it never throws on a quota breach, because blocking here
 * would punish a student for the owner's overspend.
 */
export async function recordVideoPlay(opts: {
  ownerId: string;
  durationSec: number | null;
  height: number | null;
  now?: Date;
}): Promise<RecordPlayResult | null> {
  const now = opts.now ?? new Date();
  const bytes = estimatePlayBytes(opts.durationSec, opts.height);
  if (bytes <= 0) return null; // unmeasurable asset — record nothing

  const period = periodKey(now);
  const row = await prisma.ownerUsage.upsert({
    where: { ownerId_period: { ownerId: opts.ownerId, period } },
    create: { ownerId: opts.ownerId, period, bandwidthBytes: BigInt(bytes) },
    update: { bandwidthBytes: { increment: BigInt(bytes) } },
    select: { bandwidthBytes: true, bandwidthNotifiedPct: true },
  });

  const owner = await prisma.user.findUnique({
    where: { id: opts.ownerId },
    select: { tier: true, tierExpiresAt: true },
  });
  const tier = effectiveTier(owner?.tier, owner?.tierExpiresAt, now);
  const limitGb = await getLimitForTier(tier, FEATURES.BANDWIDTH_GB_PER_MONTH);

  const usedGb = Number(row.bandwidthBytes) / BYTES_PER_GB;
  const pct = usagePct(usedGb, limitGb);
  const crossed = nextWarnLevel(pct, row.bandwidthNotifiedPct);

  if (crossed != null) {
    // Claim the threshold before the caller notifies. The guard on notifiedPct
    // makes concurrent plays that cross the same level race to a single winner,
    // so the owner gets one warning per level per month, not one per play.
    const claimed = await prisma.ownerUsage.updateMany({
      where: { ownerId: opts.ownerId, period, bandwidthNotifiedPct: { lt: crossed } },
      data: { bandwidthNotifiedPct: crossed },
    });
    if (claimed.count === 0) return { crossedPct: null, limitGb, usedGb };
  }

  return { crossedPct: crossed, limitGb, usedGb };
}
