import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));

import {
  claimActiveStudentWarning,
  countActiveStudents,
  getMonthlyBandwidthBytes,
  getUsageSummary,
  recordVideoPlay,
} from "./usage-metering";
import { getLimitForTier } from "@/lib/entitlements";
import { BYTES_PER_GB } from "./usage-metering-core";

/**
 * Server metering for the D-272 pricing axes. `effectiveTier` and the pure math
 * in usage-metering-core are deliberately NOT mocked — the point of these tests
 * is that an owner's tier and their allowance are resolved together.
 *
 * This module had no tests at all (it shipped during the testing pause), which
 * is how `countActiveStudents` came to blow up on an unstubbed query in the
 * enrol suite for several sessions while everyone read it as "red already".
 */

const mockedGetLimitForTier = vi.mocked(getLimitForTier);
const NOW = new Date("2026-07-28T12:00:00Z");

/** Answers each feature key with its own limit, like the real catalog does. */
function limits(byKey: Record<string, number>) {
  mockedGetLimitForTier.mockImplementation(async (_tier: string, key: string) => byKey[key] ?? 0);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("countActiveStudents", () => {
  it("counts distinct students active in the rolling window, excluding the owner", async () => {
    prismaMock.lessonProgress.findMany.mockResolvedValue([
      { userId: "s1" },
      { userId: "s2" },
      { userId: "s3" },
    ]);

    expect(await countActiveStudents("owner-1", NOW)).toBe(3);

    const args = prismaMock.lessonProgress.findMany.mock.calls[0][0];
    // 30-day window, owner excluded, scoped to courses this owner owns.
    expect(args.where.updatedAt.gte).toEqual(new Date("2026-06-28T12:00:00Z"));
    expect(args.where.userId).toEqual({ not: "owner-1" });
    expect(args.where.lesson.module.course).toEqual({ ownerId: "owner-1" });
    // Distinct, or a keen student would be billed as a whole classroom.
    expect(args.distinct).toEqual(["userId"]);
  });

  it("counts nobody when the owner has no activity in the window", async () => {
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    expect(await countActiveStudents("owner-1", NOW)).toBe(0);
  });
});

describe("getMonthlyBandwidthBytes", () => {
  it("reads the current period's row and narrows the BigInt", async () => {
    prismaMock.ownerUsage.findUnique.mockResolvedValue({ bandwidthBytes: BigInt(1234) });
    expect(await getMonthlyBandwidthBytes("owner-1", NOW)).toBe(1234);
    expect(prismaMock.ownerUsage.findUnique.mock.calls[0][0].where.ownerId_period).toEqual({
      ownerId: "owner-1",
      period: "2026-07",
    });
  });

  it("reports 0 for a month with no row yet", async () => {
    prismaMock.ownerUsage.findUnique.mockResolvedValue(null);
    expect(await getMonthlyBandwidthBytes("owner-1", NOW)).toBe(0);
  });
});

describe("getUsageSummary", () => {
  it("resolves every line on the owner's own tier", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      tier: "premium",
      tierExpiresAt: new Date("2026-12-31T00:00:00Z"),
    });
    prismaMock.lessonProgress.findMany.mockResolvedValue([{ userId: "s1" }, { userId: "s2" }]);
    prismaMock.ownerUsage.findUnique.mockResolvedValue({
      bandwidthBytes: BigInt(BYTES_PER_GB * 3),
    });
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 1024 * 1024 * 250 } });
    limits({ max_active_students: 100, bandwidth_gb_per_month: 50, storage_max_mb: 1000 });

    const summary = await getUsageSummary("owner-1", NOW);

    expect(summary.activeStudents).toEqual({ used: 2, limit: 100, pct: 2 });
    expect(summary.bandwidthGb).toEqual({ used: 3, limit: 50, pct: 6 });
    expect(summary.storageMb).toEqual({ used: 250, limit: 1000, pct: 25 });
    expect(summary.period).toBe("2026-07");
    expect(mockedGetLimitForTier.mock.calls.every(([tier]) => tier === "premium")).toBe(true);
  });

  // An expired paid tier buys nothing: the dashboard must show the free
  // allowance, not the plan the owner used to be on.
  it("falls back to free limits once the owner's paid tier has expired", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: new Date("2026-07-01T00:00:00Z"),
    });
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.ownerUsage.findUnique.mockResolvedValue(null);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });
    limits({ max_active_students: 15, bandwidth_gb_per_month: 5, storage_max_mb: 500 });

    const summary = await getUsageSummary("owner-1", NOW);

    expect(mockedGetLimitForTier.mock.calls.every(([tier]) => tier === "free")).toBe(true);
    // No media rows at all → 0 MB, not NaN.
    expect(summary.storageMb).toEqual({ used: 0, limit: 500, pct: 0 });
    expect(summary.bandwidthGb.used).toBe(0);
  });

  it("rounds the fractional lines to 2dp", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.ownerUsage.findUnique.mockResolvedValue({
      bandwidthBytes: BigInt(Math.round(BYTES_PER_GB * 1.23456)),
    });
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 1_234_567 } });
    limits({ max_active_students: 15, bandwidth_gb_per_month: 5, storage_max_mb: 500 });

    const summary = await getUsageSummary("owner-1", NOW);

    expect(summary.bandwidthGb.used).toBe(1.23);
    expect(summary.storageMb.used).toBe(1.18);
  });
});

describe("recordVideoPlay", () => {
  function ownerOnFree(limitGb: number) {
    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    limits({ bandwidth_gb_per_month: limitGb });
  }

  it("records nothing for an unmeasurable clip", async () => {
    expect(
      await recordVideoPlay({ ownerId: "owner-1", durationSec: null, height: 1080, now: NOW }),
    ).toBeNull();
    expect(prismaMock.ownerUsage.upsert).not.toHaveBeenCalled();
  });

  it("increments the owner's month and stays quiet well under the limit", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({
      bandwidthBytes: BigInt(BYTES_PER_GB),
      bandwidthNotifiedPct: 0,
    });
    ownerOnFree(50);

    const res = await recordVideoPlay({
      ownerId: "owner-1",
      durationSec: 60,
      height: 1080,
      now: NOW,
    });

    expect(res).toEqual({ crossedPct: null, limitGb: 50, usedGb: 1 });
    const upsertArgs = prismaMock.ownerUsage.upsert.mock.calls[0][0];
    expect(upsertArgs.create.bandwidthBytes).toBe(BigInt(18_750_000));
    expect(upsertArgs.update.bandwidthBytes).toEqual({ increment: BigInt(18_750_000) });
    expect(upsertArgs.where.ownerId_period.period).toBe("2026-07");
    expect(prismaMock.ownerUsage.updateMany).not.toHaveBeenCalled();
  });

  it("claims the 80% level once and reports it", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({
      bandwidthBytes: BigInt(BYTES_PER_GB * 45),
      bandwidthNotifiedPct: 0,
    });
    prismaMock.ownerUsage.updateMany.mockResolvedValue({ count: 1 });
    ownerOnFree(50);

    const res = await recordVideoPlay({
      ownerId: "owner-1",
      durationSec: 60,
      height: 1080,
      now: NOW,
    });

    expect(res?.crossedPct).toBe(80);
    expect(prismaMock.ownerUsage.updateMany.mock.calls[0][0].where.bandwidthNotifiedPct).toEqual({
      lt: 80,
    });
  });

  // Two concurrent plays can cross the same level; only the one that wins the
  // conditional update announces it, so the owner gets one warning, not two.
  it("reports no crossing when another play already claimed the level", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({
      bandwidthBytes: BigInt(BYTES_PER_GB * 45),
      bandwidthNotifiedPct: 0,
    });
    prismaMock.ownerUsage.updateMany.mockResolvedValue({ count: 0 });
    ownerOnFree(50);

    const res = await recordVideoPlay({
      ownerId: "owner-1",
      durationSec: 60,
      height: 1080,
      now: NOW,
    });

    expect(res).toEqual({ crossedPct: null, limitGb: 50, usedGb: 45 });
  });

  // Overspend never throws: blocking here would punish a student for the
  // owner's bill (this axis warns, it does not gate).
  it("returns a result past 100% instead of failing the play", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({
      bandwidthBytes: BigInt(BYTES_PER_GB * 120),
      bandwidthNotifiedPct: 80,
    });
    prismaMock.ownerUsage.updateMany.mockResolvedValue({ count: 1 });
    ownerOnFree(50);

    const res = await recordVideoPlay({
      ownerId: "owner-1",
      durationSec: 60,
      height: 1080,
      now: NOW,
    });

    expect(res?.crossedPct).toBe(100);
    expect(res?.usedGb).toBe(120);
  });
});

describe("claimActiveStudentWarning", () => {
  it("says nothing below the first threshold", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({ activeNotifiedPct: 0 });
    expect(await claimActiveStudentWarning("owner-1", 10, 100, NOW)).toBeNull();
    expect(prismaMock.ownerUsage.updateMany).not.toHaveBeenCalled();
  });

  it("claims 80% once and returns it", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({ activeNotifiedPct: 0 });
    prismaMock.ownerUsage.updateMany.mockResolvedValue({ count: 1 });
    expect(await claimActiveStudentWarning("owner-1", 80, 100, NOW)).toBe(80);
  });

  // The watermark is persisted precisely so the owner isn't told "you're at 80%"
  // on every enrolment after the 80th.
  it("stays quiet on later enrolments at the same level", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({ activeNotifiedPct: 80 });
    expect(await claimActiveStudentWarning("owner-1", 85, 100, NOW)).toBeNull();
    expect(prismaMock.ownerUsage.updateMany).not.toHaveBeenCalled();
  });

  it("still announces 100% to an owner already warned at 80%", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({ activeNotifiedPct: 80 });
    prismaMock.ownerUsage.updateMany.mockResolvedValue({ count: 1 });
    expect(await claimActiveStudentWarning("owner-1", 100, 100, NOW)).toBe(100);
  });

  it("returns null when a concurrent enrolment claimed the level first", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({ activeNotifiedPct: 0 });
    prismaMock.ownerUsage.updateMany.mockResolvedValue({ count: 0 });
    expect(await claimActiveStudentWarning("owner-1", 100, 100, NOW)).toBeNull();
  });

  // A limit of 0 (a tier with no allowance) must read as 100%, not Infinity.
  it("treats any usage against a zero limit as full", async () => {
    prismaMock.ownerUsage.upsert.mockResolvedValue({ activeNotifiedPct: 0 });
    prismaMock.ownerUsage.updateMany.mockResolvedValue({ count: 1 });
    expect(await claimActiveStudentWarning("owner-1", 1, 0, NOW)).toBe(100);
  });
});
