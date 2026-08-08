import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { findTrashedImageUrls } from "./trashed-media";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

const docWith = (...srcs: string[]) => ({
  type: "doc",
  content: srcs.map((src) => ({ type: "contentImage", attrs: { src } })),
});

describe("findTrashedImageUrls", () => {
  it("chỉ trả URL có row đang ở thùng rác", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([{ url: "b.png" }] as never);

    await expect(findTrashedImageUrls(docWith("a.png", "b.png"))).resolves.toEqual(["b.png"]);
    expect(prismaMock.mediaAsset.findMany).toHaveBeenCalledWith({
      where: { url: { in: ["a.png", "b.png"] }, deletedAt: { not: null } },
      select: { url: true },
    });
  });

  it("doc không có ảnh ⇒ không truy vấn DB", async () => {
    await expect(findTrashedImageUrls({ type: "doc", content: [] })).resolves.toEqual([]);
    expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
  });

  it("doc null ⇒ mảng rỗng, không ném", async () => {
    await expect(findTrashedImageUrls(null)).resolves.toEqual([]);
    expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
  });

  it("bỏ row có url null (video Bunny không có url)", async () => {
    prismaMock.mediaAsset.findMany.mockResolvedValue([{ url: null }, { url: "a.png" }] as never);
    await expect(findTrashedImageUrls(docWith("a.png"))).resolves.toEqual(["a.png"]);
  });
});
