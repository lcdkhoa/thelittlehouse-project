import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));
vi.mock("@/lib/media-trash", () => ({ trashedBytesForOwner: vi.fn(async () => 0) }));

import { assertStorageWithin, usedBytesForOwner } from "./media-storage";
import { getLimitForTier } from "@/lib/entitlements";
import { trashedBytesForOwner } from "@/lib/media-trash";

const mockedLimit = vi.mocked(getLimitForTier);

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedLimit.mockResolvedValue(200); // 200 MB cap
  prismaMock.lessonAttachment.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });
});

describe("assertStorageWithin", () => {
  it("allows an upload that fits under the cap", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 100 * 1024 * 1024 } });
    await expect(
      assertStorageWithin({ ownerId: "o1", ownerTier: "free", addBytes: 50 * 1024 * 1024 }),
    ).resolves.toBeUndefined();
  });

  it("throws FeatureError when the sum would exceed the cap", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 180 * 1024 * 1024 } });
    await expect(
      assertStorageWithin({ ownerId: "o1", ownerTier: "free", addBytes: 50 * 1024 * 1024 }),
    ).rejects.toMatchObject({ name: "FeatureError", feature: "storage_max_mb" });
  });

  it("treats a null sizeBytes sum as zero used", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });
    await expect(
      assertStorageWithin({ ownerId: "o1", ownerTier: "free", addBytes: 10 * 1024 * 1024 }),
    ).resolves.toBeUndefined();
  });

  // ── Thùng rác giữ chỗ (spec 2026-08-08 §5.2) ───────────────────────────────
  it("vượt cap mà thùng rác còn tệp ⇒ lỗi mang trashedMb để UI mời DỌN RÁC chứ không mời nâng gói", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 190 * 1024 * 1024 } });
    vi.mocked(trashedBytesForOwner).mockResolvedValue(5 * 1024 * 1024);

    await expect(
      assertStorageWithin({ ownerId: "o1", ownerTier: "free", addBytes: 50 * 1024 * 1024 }),
    ).rejects.toMatchObject({ name: "FeatureError", trashedMb: 5 });
  });

  it("thùng rác rỗng ⇒ trashedMb = 0 (chỉ khi đó UI mới được upsell)", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 190 * 1024 * 1024 } });
    vi.mocked(trashedBytesForOwner).mockResolvedValue(0);

    await expect(
      assertStorageWithin({ ownerId: "o1", ownerTier: "free", addBytes: 50 * 1024 * 1024 }),
    ).rejects.toMatchObject({ trashedMb: 0 });
  });

  it("KHÔNG hỏi thùng rác khi upload vẫn lọt cap — một truy vấn thừa mỗi lần upload", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 10 * 1024 * 1024 } });
    await assertStorageWithin({ ownerId: "o1", ownerTier: "free", addBytes: 1024 });
    expect(trashedBytesForOwner).not.toHaveBeenCalled();
  });
});

describe("usedBytesForOwner", () => {
  it("cộng cả dung lượng tệp đính kèm vào tổng đã dùng", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 100 } });
    prismaMock.lessonAttachment.aggregate.mockResolvedValue({ _sum: { sizeBytes: 40 } });
    await expect(usedBytesForOwner("owner-1")).resolves.toBe(140);
  });

  it("coi tổng attachment rỗng là 0 chứ không phải NaN", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });
    prismaMock.lessonAttachment.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });
    await expect(usedBytesForOwner("owner-1")).resolves.toBe(0);
  });
});
