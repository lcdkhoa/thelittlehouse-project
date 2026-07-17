import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ getLimitForTier: vi.fn() }));

import { assertStorageWithin } from "./media-storage";
import { getLimitForTier } from "@/lib/entitlements";

const mockedLimit = vi.mocked(getLimitForTier);

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedLimit.mockResolvedValue(200); // 200 MB cap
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
});
