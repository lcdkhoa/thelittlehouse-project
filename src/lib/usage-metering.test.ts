import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));
vi.mock("@/lib/class-seats", () => ({ getSeatStatus: vi.fn() }));

import { getMonthlyBandwidthBytes, getUsageSummary, recordVideoPlay } from "./usage-metering";
import { getLimitForTier } from "@/lib/entitlements";
import { getSeatStatus } from "@/lib/class-seats";
import { BYTES_PER_GB } from "./usage-metering-core";

/**
 * Server metering for the D-272 pricing axes. `effectiveTier` and the pure math
 * in usage-metering-core are deliberately NOT mocked — the point of these tests
 * is that an owner's tier and their allowance are resolved together.
 *
 * Học sinh KHÔNG còn đo bằng "hoạt động trong 30 ngày" (pha 2 của epic Lớp học):
 * `countActiveStudents`/`claimActiveStudentWarning` đã bị xoá, con số ghế giờ do
 * `getSeatStatus` (`class-seats.ts`, có bộ test riêng) trả về.
 */

const mockedGetLimitForTier = vi.mocked(getLimitForTier);
const mockedGetSeatStatus = vi.mocked(getSeatStatus);
const NOW = new Date("2026-07-28T12:00:00Z");

/** Answers each feature key with its own limit, like the real catalog does. */
function limits(byKey: Record<string, number>) {
  mockedGetLimitForTier.mockImplementation(async (_tier: string, key: string) => byKey[key] ?? 0);
}

function seatStatus(over: Partial<Awaited<ReturnType<typeof getSeatStatus>>> = {}) {
  mockedGetSeatStatus.mockResolvedValue({
    accountUsed: 0,
    accountLimit: 15,
    perClassLimit: 15,
    bonusSeats: 0,
    bonusExpiresAt: null,
    periodLearners: 0,
    periodFrom: new Date("2026-01-01T00:00:00Z"),
    periodTo: new Date("2027-01-01T00:00:00Z"),
    ...over,
  });
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  seatStatus();
  // Default: no attachments. Individual tests override to assert the D-331 fix.
  prismaMock.lessonAttachment.aggregate.mockResolvedValue({ _sum: { sizeBytes: 0 } });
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
    seatStatus({ accountUsed: 2, accountLimit: 100, perClassLimit: 60 });
    prismaMock.ownerUsage.findUnique.mockResolvedValue({
      bandwidthBytes: BigInt(BYTES_PER_GB * 3),
    });
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 1024 * 1024 * 250 } });
    limits({ bandwidth_gb_per_month: 50, storage_max_mb: 1000 });

    const summary = await getUsageSummary("owner-1", NOW);

    expect(summary.seats).toEqual({ used: 2, limit: 100, pct: 2 });
    expect(summary.perClassLimit).toBe(60);
    expect(summary.bandwidthGb).toEqual({ used: 3, limit: 50, pct: 6 });
    expect(summary.storageMb).toEqual({ used: 250, limit: 1000, pct: 25 });
    expect(summary.period).toBe("2026-07");
    expect(mockedGetLimitForTier.mock.calls.every(([tier]) => tier === "premium")).toBe(true);
  });

  // Ghế đến từ getSeatStatus nguyên vẹn: ngoại lệ đã cộng vào trần, và lượt học
  // viên trong kỳ đi kèm để màn hình nói được "đang giữ / đã dạy trong kỳ".
  it("mang nguyên trạng thái ghế ra ngoài, kể cả ngoại lệ còn hạn", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    const bonusExpiresAt = new Date("2026-09-01T00:00:00Z");
    seatStatus({
      accountUsed: 18,
      accountLimit: 25, // 15 của gói free + 10 ghế ngoại lệ
      perClassLimit: 25,
      bonusSeats: 10,
      bonusExpiresAt,
      periodLearners: 41,
    });
    prismaMock.ownerUsage.findUnique.mockResolvedValue(null);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });
    limits({ bandwidth_gb_per_month: 5, storage_max_mb: 500 });

    const summary = await getUsageSummary("owner-1", NOW);

    expect(summary.seats).toEqual({ used: 18, limit: 25, pct: 72 });
    expect(summary.bonusSeats).toBe(10);
    expect(summary.bonusExpiresAt).toBe(bonusExpiresAt);
    // Lượt học viên trong kỳ CHỈ hiển thị (Đ5) — nó vượt trần ghế là bình thường.
    expect(summary.periodLearners).toBe(41);
    expect(mockedGetSeatStatus).toHaveBeenCalledWith("owner-1", NOW);
  });

  // An expired paid tier buys nothing: the dashboard must show the free
  // allowance, not the plan the owner used to be on.
  it("falls back to free limits once the owner's paid tier has expired", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: new Date("2026-07-01T00:00:00Z"),
    });
    prismaMock.ownerUsage.findUnique.mockResolvedValue(null);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });
    limits({ bandwidth_gb_per_month: 5, storage_max_mb: 500 });

    const summary = await getUsageSummary("owner-1", NOW);

    expect(mockedGetLimitForTier.mock.calls.every(([tier]) => tier === "free")).toBe(true);
    // No media rows at all → 0 MB, not NaN.
    expect(summary.storageMb).toEqual({ used: 0, limit: 500, pct: 0 });
    expect(summary.bandwidthGb.used).toBe(0);
  });

  it("rounds the fractional lines to 2dp", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    prismaMock.ownerUsage.findUnique.mockResolvedValue({
      bandwidthBytes: BigInt(Math.round(BYTES_PER_GB * 1.23456)),
    });
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 1_234_567 } });
    limits({ bandwidth_gb_per_month: 5, storage_max_mb: 500 });

    const summary = await getUsageSummary("owner-1", NOW);

    expect(summary.bandwidthGb.used).toBe(1.23);
    expect(summary.storageMb.used).toBe(1.18);
  });

  // Khóa mồ côi / chủ khóa bị xoá: getSeatStatus vẫn trả trần free, màn hình
  // không được nổ (§13.8 luật 6).
  it("không nổ khi không đọc được hàng User của chủ khóa", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.ownerUsage.findUnique.mockResolvedValue(null);
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });
    limits({ bandwidth_gb_per_month: 5, storage_max_mb: 500 });

    const summary = await getUsageSummary("owner-1", NOW);

    expect(summary.seats).toEqual({ used: 0, limit: 15, pct: 0 });
    expect(mockedGetLimitForTier.mock.calls.every(([tier]) => tier === "free")).toBe(true);
  });

  // D-331: getUsageSummary tính riêng mediaAsset.aggregate, bỏ sót lessonAttachment
  // (D-329) — trang Mức sử dụng báo thiếu trong khi assertStorageWithin (qua
  // usedBytesForOwner) đã cộng cả hai. Con số hiển thị phải khớp con số chặn upload.
  it("dung lượng hiển thị phải khớp cổng chặn upload — cộng cả tệp đính kèm", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ tier: "free", tierExpiresAt: null });
    prismaMock.ownerUsage.findUnique.mockResolvedValue(null);
    // 50 MB media + 50 MB attachment = 100 MB, không phải 50.
    prismaMock.mediaAsset.aggregate.mockResolvedValue({
      _sum: { sizeBytes: 50 * 1024 * 1024 },
    });
    prismaMock.lessonAttachment.aggregate.mockResolvedValue({
      _sum: { sizeBytes: 50 * 1024 * 1024 },
    });
    limits({ bandwidth_gb_per_month: 5, storage_max_mb: 500 });

    const summary = await getUsageSummary("owner-1", NOW);

    expect(summary.storageMb.used).toBe(100);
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

// `countActiveStudents` và `claimActiveStudentWarning` đã bị xoá cùng cửa sổ
// 30 ngày: không còn đường nào chặn ghi danh theo sức chứa, nên cũng không còn
// ngưỡng 80%/100% để cảnh báo trên đường đó. Cột `OwnerUsage.activeNotifiedPct`
// vẫn còn trong DB (dữ liệu cũ) nhưng không ai ghi nữa.
describe("bề mặt module sau khi bỏ cửa sổ 30 ngày", () => {
  it("không còn xuất countActiveStudents / claimActiveStudentWarning", async () => {
    const mod = await import("./usage-metering");
    expect("countActiveStudents" in mod).toBe(false);
    expect("claimActiveStudentWarning" in mod).toBe(false);
  });
});
