import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/utils/bunny-stream", () => ({ deleteBunnyVideo: vi.fn() }));
vi.mock("@/utils/cloudflare-bucket", () => ({ deleteObject: vi.fn() }));
vi.mock("@/lib/media-usage", () => ({
  findUsage: vi.fn().mockResolvedValue({ refs: [], hiddenCount: 0 }),
}));
vi.mock("cloudinary", () => ({ v2: { config: vi.fn(), uploader: { destroy: vi.fn() } } }));

import { v2 as cloudinary } from "cloudinary";
import { findUsage } from "@/lib/media-usage";
import { deleteBunnyVideo } from "@/utils/bunny-stream";
import { deleteObject } from "@/utils/cloudflare-bucket";
import {
  PURGE_BATCH_SIZE,
  TRASH_RETENTION_DAYS,
  TRASH_WARN_DAYS,
  daysLeftBeforePurge,
  deleteProviderBits,
  purgeAsset,
  trashedBytesForOwner,
} from "./media-trash";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(findUsage).mockResolvedValue({ refs: [], hiddenCount: 0 });
});

describe("hằng số", () => {
  it("giữ 7 ngày, cảnh báo ở ngày 5 (còn 2 ngày), purge theo lô 50", () => {
    expect(TRASH_RETENTION_DAYS).toBe(7);
    expect(TRASH_WARN_DAYS).toBe(5);
    // Vercel cắt function ở 300s, nên purge phải chia lô thay vì quét hết một lần.
    expect(PURGE_BATCH_SIZE).toBe(50);
    expect(TRASH_WARN_DAYS).toBeLessThan(TRASH_RETENTION_DAYS);
  });
});

describe("daysLeftBeforePurge", () => {
  it("trả 7 ngay lúc vừa bỏ vào thùng rác", () => {
    const now = new Date("2026-08-10T00:00:00Z");
    expect(daysLeftBeforePurge(now, now)).toBe(7);
  });

  it("trả 2 ở ngày thứ 5", () => {
    expect(
      daysLeftBeforePurge(new Date("2026-08-05T00:00:00Z"), new Date("2026-08-10T00:00:00Z")),
    ).toBe(2);
  });

  it("không bao giờ âm", () => {
    expect(
      daysLeftBeforePurge(new Date("2026-07-01T00:00:00Z"), new Date("2026-08-10T00:00:00Z")),
    ).toBe(0);
  });
});

describe("deleteProviderBits", () => {
  it("VIDEO ⇒ Bunny; AUDIO ⇒ R2; IMAGE ⇒ Cloudinary", async () => {
    await deleteProviderBits({ kind: "VIDEO", bunnyVideoId: "bv1", url: null, providerKey: null });
    expect(deleteBunnyVideo).toHaveBeenCalledWith("bv1");

    await deleteProviderBits({ kind: "AUDIO", bunnyVideoId: null, url: "u", providerKey: "k" });
    expect(deleteObject).toHaveBeenCalledWith("k");

    await deleteProviderBits({ kind: "IMAGE", bunnyVideoId: null, url: "u", providerKey: "pk" });
    expect(cloudinary.uploader.destroy).toHaveBeenCalledWith("pk");
  });

  it("không ném khi provider lỗi — một lỗi mạng không được làm đứt cả lượt purge", async () => {
    vi.mocked(deleteBunnyVideo).mockRejectedValueOnce(new Error("boom"));
    await expect(
      deleteProviderBits({ kind: "VIDEO", bunnyVideoId: "bv1", url: null, providerKey: null }),
    ).resolves.toBeUndefined();
  });

  it("thiếu handle thì không gọi provider nào", async () => {
    await deleteProviderBits({ kind: "IMAGE", bunnyVideoId: null, url: "u", providerKey: null });
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
  });
});

describe("purgeAsset", () => {
  const VIEWER = { userId: "u1", isAdmin: false };

  it("tính ref TRƯỚC khi xoá row — tính sau thì mối nối đã đứt và báo-lỗ luôn rỗng", async () => {
    const order: string[] = [];
    vi.mocked(findUsage).mockImplementation(async () => {
      order.push("findUsage");
      return { refs: [{ kind: "lesson", label: "Bài 1", lessonId: "l1" }], hiddenCount: 0 };
    });
    prismaMock.mediaAsset.delete.mockImplementation(async () => {
      order.push("delete");
      return {};
    });

    const res = await purgeAsset(
      { id: "m1", kind: "VIDEO", bunnyVideoId: "bv1", url: null, providerKey: null },
      VIEWER,
    );

    expect(order).toEqual(["findUsage", "delete"]);
    expect(res.refs).toHaveLength(1);
    expect(deleteBunnyVideo).toHaveBeenCalledWith("bv1");
  });

  it("chuyển tiếp viewer nguyên vẹn cho findUsage và trả kèm hiddenCount", async () => {
    // Nơi gọi quyết định ai là "người hỏi": route dùng người bấm, cron dùng owner
    // nhận thông báo. purgeAsset không được tự chọn hộ.
    vi.mocked(findUsage).mockResolvedValue({
      refs: [{ kind: "lesson", label: "L1" }],
      hiddenCount: 2,
    });
    const res = await purgeAsset(
      { id: "m1", kind: "AUDIO", bunnyVideoId: null, url: "u", providerKey: "k" },
      VIEWER,
    );
    expect(findUsage).toHaveBeenCalledWith(
      { id: "m1", kind: "AUDIO", bunnyVideoId: null, url: "u" },
      VIEWER,
    );
    expect(res).toEqual({ refs: [{ kind: "lesson", label: "L1" }], hiddenCount: 2 });
  });

  it("provider lỗi thì row vẫn bị xoá (best-effort như route hiện tại)", async () => {
    vi.mocked(cloudinary.uploader.destroy).mockRejectedValueOnce(new Error("boom"));
    await expect(
      purgeAsset(
        { id: "m2", kind: "IMAGE", bunnyVideoId: null, url: "u", providerKey: "pk" },
        VIEWER,
      ),
    ).resolves.toEqual({ refs: [], hiddenCount: 0 });
    expect(prismaMock.mediaAsset.delete).toHaveBeenCalledWith({ where: { id: "m2" } });
  });
});

describe("trashedBytesForOwner", () => {
  it("chỉ cộng row đang ở thùng rác, bỏ FAILED", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: 2048 } });
    await expect(trashedBytesForOwner("u1")).resolves.toBe(2048);
    expect(prismaMock.mediaAsset.aggregate).toHaveBeenCalledWith({
      where: { ownerId: "u1", deletedAt: { not: null }, status: { not: "FAILED" } },
      _sum: { sizeBytes: true },
    });
  });

  it("chưa có gì trong thùng rác ⇒ 0, không phải null", async () => {
    prismaMock.mediaAsset.aggregate.mockResolvedValue({ _sum: { sizeBytes: null } });
    await expect(trashedBytesForOwner("u1")).resolves.toBe(0);
  });
});
