import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { generateShareToken, resolveSharedCourse } from "./share-access";

beforeEach(() => resetPrismaMock());

describe("generateShareToken", () => {
  it("returns an 18-char hex string, unique across calls", () => {
    const a = generateShareToken();
    const b = generateShareToken();
    expect(a).toMatch(/^[0-9a-f]{18}$/);
    expect(a).not.toBe(b);
  });
});

describe("resolveSharedCourse", () => {
  it("trả khoá kèm visibility khi (slug, token) khớp", async () => {
    prismaMock.course.findFirst.mockResolvedValue({
      id: "c1",
      slug: "he-tieu-hoa",
      visibility: "PRIVATE",
    } as never);
    await expect(resolveSharedCourse("he-tieu-hoa", "tok")).resolves.toEqual({
      courseId: "c1",
      slug: "he-tieu-hoa",
      visibility: "PRIVATE",
    });
  });

  it("trả khoá khi tra bằng course id thay vì slug (phục vụ enroll)", async () => {
    prismaMock.course.findFirst.mockResolvedValue({
      id: "c1",
      slug: "he-tieu-hoa",
      visibility: "PRIVATE",
    } as never);
    await expect(resolveSharedCourse("c1", "tok")).resolves.toEqual({
      courseId: "c1",
      slug: "he-tieu-hoa",
      visibility: "PRIVATE",
    });
    expect(prismaMock.course.findFirst).toHaveBeenCalledWith({
      where: {
        OR: [{ id: "c1" }, { slug: "c1" }],
        shareToken: "tok",
      },
      select: { id: true, slug: true, visibility: true },
    });
  });

  it("trả null khi token rỗng và KHÔNG chạm DB", async () => {
    await expect(resolveSharedCourse("he-tieu-hoa", null)).resolves.toBeNull();
    await expect(resolveSharedCourse("he-tieu-hoa", "")).resolves.toBeNull();
    expect(prismaMock.course.findFirst).not.toHaveBeenCalled();
  });

  it("trả null khi token đã bị xoay vòng", async () => {
    prismaMock.course.findFirst.mockResolvedValue(null as never);
    await expect(resolveSharedCourse("he-tieu-hoa", "cu")).resolves.toBeNull();
  });
});
