import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { syncBodyMediaRefs } from "./media-body-refs";

beforeEach(resetPrismaMock);

describe("syncBodyMediaRefs", () => {
  it("KHÔNG ghi gì khi tập khoá không đổi — autosave tối thiểu 3 giây", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "courses/a" }]);
    const wrote = await syncBodyMediaRefs({ source: "BODY", lessonId: "l1" }, [
      "https://res.cloudinary.com/d/image/upload/v1/courses/a.png",
    ]);
    expect(wrote).toBe(false);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(prismaMock.mediaBodyRef.deleteMany).not.toHaveBeenCalled();
  });

  it("thứ tự URL khác nhau vẫn là CÙNG một tập ⇒ vẫn no-op", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "b" }, { usageKey: "a" }]);
    const wrote = await syncBodyMediaRefs({ source: "BODY", lessonId: "l1" }, ["a", "b"]);
    expect(wrote).toBe(false);
  });

  it("ghi lại bằng deleteMany + createMany TRONG MỘT transaction, neo theo source", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.findMany.mockResolvedValue([{ id: "m1", usageKey: "a" }]);
    const wrote = await syncBodyMediaRefs({ source: "QUIZ", lessonId: "l1" }, ["a", "b"]);

    expect(wrote).toBe(true);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.mediaBodyRef.deleteMany).toHaveBeenCalledWith({
      where: { lessonId: "l1", source: "QUIZ" },
    });
    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [
        { lessonId: "l1", source: "QUIZ", usageKey: "a", assetId: "m1" },
        { lessonId: "l1", source: "QUIZ", usageKey: "b", assetId: null },
      ],
    });
  });

  it("ref ghi được với assetId = null — ảnh có thể nhúng TRƯỚC khi có row MediaAsset", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    await syncBodyMediaRefs({ source: "BANK", bankQuestionId: "b1" }, ["x"]);
    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [{ bankQuestionId: "b1", source: "BANK", usageKey: "x", assetId: null }],
    });
  });

  it("thân bài và quiz của CÙNG bài học là hai tập ref riêng — không cái nào xoá cái nào", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
    prismaMock.mediaAsset.findMany.mockResolvedValue([]);
    await syncBodyMediaRefs({ source: "BODY", lessonId: "l1" }, ["a"]);
    expect(prismaMock.mediaBodyRef.deleteMany).toHaveBeenCalledWith({
      where: { lessonId: "l1", source: "BODY" },
    });
    // KHÔNG được là `{ lessonId: "l1" }` trơn: thiếu `source` thì lưu quiz sẽ
    // cuốn sạch ref của thân bài, và ngược lại.
    expect(prismaMock.mediaBodyRef.deleteMany).not.toHaveBeenCalledWith({
      where: { lessonId: "l1" },
    });
  });

  it("tập rỗng ⇒ chỉ deleteMany, KHÔNG createMany rỗng (câu SQL vô nghĩa)", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "a" }]);
    const wrote = await syncBodyMediaRefs({ source: "BODY", lessonId: "l1" }, []);
    expect(wrote).toBe(true);
    expect(prismaMock.mediaBodyRef.deleteMany).toHaveBeenCalled();
    expect(prismaMock.mediaBodyRef.createMany).not.toHaveBeenCalled();
  });

  it("không hỏi MediaAsset khi không có khoá nào", async () => {
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "a" }]);
    await syncBodyMediaRefs({ source: "BODY", lessonId: "l1" }, []);
    expect(prismaMock.mediaAsset.findMany).not.toHaveBeenCalled();
  });
});
