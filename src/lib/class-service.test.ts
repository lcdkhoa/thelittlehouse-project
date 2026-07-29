import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { getOrCreateOpenClass } from "./class-service";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("getOrCreateOpenClass", () => {
  it("trả về lớp OPEN đã có, không tạo thêm", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ openClassId: "cls-open" });

    expect(await getOrCreateOpenClass("c1")).toBe("cls-open");
    expect(prismaMock.class.create).not.toHaveBeenCalled();
  });

  it("tạo lớp OPEN và trỏ Course.openClassId sang nó khi chưa có", async () => {
    prismaMock.course.findUnique
      .mockResolvedValueOnce({ openClassId: null }) // lượt đọc ngoài transaction
      .mockResolvedValueOnce({ openClassId: null }); // đọc lại bên trong transaction
    prismaMock.class.create.mockResolvedValue({ id: "cls-new" });

    expect(await getOrCreateOpenClass("c1")).toBe("cls-new");
    expect(prismaMock.class.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ courseId: "c1", kind: "OPEN" }),
      }),
    );
    expect(prismaMock.course.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { openClassId: "cls-new" },
    });
  });

  it("lớp OPEN sinh ra để title null (UI render nhãn i18n, không lưu chuỗi vào DB)", async () => {
    prismaMock.course.findUnique
      .mockResolvedValueOnce({ openClassId: null })
      .mockResolvedValueOnce({ openClassId: null });
    prismaMock.class.create.mockResolvedValue({ id: "cls-new" });

    await getOrCreateOpenClass("c1");

    const data = prismaMock.class.create.mock.calls[0][0].data;
    expect(data.title).toBeUndefined();
  });

  it("không tạo trùng khi một lượt gọi song song đã tạo trước (đọc lại trong transaction)", async () => {
    prismaMock.course.findUnique
      .mockResolvedValueOnce({ openClassId: null }) // ngoài transaction: chưa có
      .mockResolvedValueOnce({ openClassId: "cls-raced" }); // trong transaction: đã có

    expect(await getOrCreateOpenClass("c1")).toBe("cls-raced");
    expect(prismaMock.class.create).not.toHaveBeenCalled();
  });

  it("ném lỗi khi khóa không tồn tại", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);

    await expect(getOrCreateOpenClass("nope")).rejects.toThrow("Course not found");
  });
});
