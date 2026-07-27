import "server-only";
import { prisma } from "@/lib/prisma";
import { getLimitForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { effectiveTier } from "@/lib/subscription-core";
import {
  activeSince,
  bytesToGb,
  estimatePlayBytes,
  nextWarnLevel,
  periodKey,
  usagePct,
  BYTES_PER_GB,
} from "@/lib/usage-metering-core";

/**
 * Server metering for the two D-272 pricing axes: ACTIVE STUDENTS (the pricing
 * axis) and VIDEO BANDWIDTH (the largest variable cost). Both are attributed to
 * the course OWNER, never the actor — a co-teacher's or a student's action
 * spends the owner's allowance, exactly like every other owner-tier gate.
 */

/**
 * Distinct students with at least one learning activity in the rolling window,
 * across every course this owner owns.
 *
 * "Activity" = a LessonProgress row touched inside the window. That single
 * signal is used on purpose: progress is written by lesson completion AND by
 * quiz grading, so it covers the ways a learner actually consumes a course,
 * while an enrolment that never started writes nothing — which is the whole
 * point of charging for ACTIVE rather than enrolled students (D-269).
 *
 * The owner themself is excluded: a teacher previewing their own course must
 * not consume a seat.
 */
export async function countActiveStudents(ownerId: string, now: Date = new Date()): Promise<number> {
  const rows = await prisma.lessonProgress.findMany({
    where: {
      updatedAt: { gte: activeSince(now) },
      userId: { not: ownerId },
      lesson: { module: { course: { ownerId } } },
    },
    select: { userId: true },
    distinct: ["userId"],
  });
  return rows.length;
}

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
  activeStudents: UsageLine;
  /** Bandwidth in GB (fractional), for the current calendar month. */
  bandwidthGb: UsageLine;
  storageMb: UsageLine;
  period: string;
}

/**
 * Everything the teacher usage dashboard shows, resolved on the owner's own
 * effective tier. Read-only: never gates, never writes.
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

  const [activeUsed, bandwidthBytes, storageAgg, activeLimit, bandwidthLimitGb, storageLimitMb] =
    await Promise.all([
      countActiveStudents(ownerId, now),
      getMonthlyBandwidthBytes(ownerId, now),
      prisma.mediaAsset.aggregate({ where: { ownerId }, _sum: { sizeBytes: true } }),
      getLimitForTier(tier, FEATURES.MAX_ACTIVE_STUDENTS),
      getLimitForTier(tier, FEATURES.BANDWIDTH_GB_PER_MONTH),
      getLimitForTier(tier, FEATURES.STORAGE_MAX_MB),
    ]);

  const usedGb = bytesToGb(bandwidthBytes);
  const usedMb = (storageAgg._sum.sizeBytes ?? 0) / (1024 * 1024);

  return {
    activeStudents: {
      used: activeUsed,
      limit: activeLimit,
      pct: usagePct(activeUsed, activeLimit),
    },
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

/**
 * Claim the next active-student warning threshold for this owner, if the given
 * usage has newly crossed one. Returns the level to announce, or null.
 *
 * Split from "count" on purpose: the count is a live query run on every enrol
 * attempt, while the WATERMARK is persisted, so the owner hears about 80% once
 * a month rather than on every enrolment after the 80th percent.
 */
export async function claimActiveStudentWarning(
  ownerId: string,
  used: number,
  limit: number,
  now: Date = new Date(),
): Promise<number | null> {
  const pct = usagePct(used, limit);
  const period = periodKey(now);

  const row = await prisma.ownerUsage.upsert({
    where: { ownerId_period: { ownerId, period } },
    create: { ownerId, period },
    update: {},
    select: { activeNotifiedPct: true },
  });

  const crossed = nextWarnLevel(pct, row.activeNotifiedPct);
  if (crossed == null) return null;

  const claimed = await prisma.ownerUsage.updateMany({
    where: { ownerId, period, activeNotifiedPct: { lt: crossed } },
    data: { activeNotifiedPct: crossed },
  });
  return claimed.count > 0 ? crossed : null;
}
