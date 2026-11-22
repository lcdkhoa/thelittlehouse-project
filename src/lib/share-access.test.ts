import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { generateShareToken, resolveSharedCourse, verifyShareToken } from "./share-access";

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

  it("resolveSharedCourse KHÔNG khớp theo id", async () => {
    prismaMock.course.findFirst.mockResolvedValue({
      id: "c1",
      slug: "he-tieu-hoa",
      visibility: "PRIVATE",
    } as never);
    await resolveSharedCourse("he-tieu-hoa", "tok");
    expect(prismaMock.course.findFirst).toHaveBeenCalledWith({
      where: {
        slug: "he-tieu-hoa",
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

describe("verifyShareToken", () => {
  it("verifyShareToken KHÔNG khớp theo slug", async () => {
    prismaMock.course.findFirst.mockResolvedValue({ id: "c1" } as never);
    await verifyShareToken("c1", "tok");
    expect(prismaMock.course.findFirst).toHaveBeenCalledWith({
      where: {
        id: "c1",
        shareToken: "tok",
      },
      select: { id: true },
    });
  });

  it("trả false khi token rỗng và KHÔNG chạm DB", async () => {
    await expect(verifyShareToken("c1", null)).resolves.toBe(false);
    await expect(verifyShareToken("c1", "")).resolves.toBe(false);
    expect(prismaMock.course.findFirst).not.toHaveBeenCalled();
  });

  it("trả false khi không khớp token", async () => {
    prismaMock.course.findFirst.mockResolvedValue(null as never);
    await expect(verifyShareToken("c1", "sai")).resolves.toBe(false);
  });
});
