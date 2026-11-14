import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import {
  generateShareToken,
  resolveShareGuest,
  resolveSharedCourse,
  verifyShareToken,
} from "./share-access";

beforeEach(() => resetPrismaMock());

describe("generateShareToken", () => {
  it("returns an 18-char hex string, unique across calls", () => {
    const a = generateShareToken();
    const b = generateShareToken();
    expect(a).toMatch(/^[0-9a-f]{18}$/);
    expect(a).not.toBe(b);
  });
});

describe("resolveShareGuest", () => {
  it("returns null when token is missing", async () => {
    expect(await resolveShareGuest("slug", undefined)).toBeNull();
    expect(await resolveShareGuest("slug", "")).toBeNull();
  });

  it("returns a guest when slug + token match a course", async () => {
    prismaMock.course.findFirst.mockResolvedValue({
      id: "c1",
      slug: "s1",
      visibility: "PRIVATE",
    } as never);
    const g = await resolveShareGuest("s1", "tok");
    expect(g).toEqual({ kind: "guest", courseId: "c1", slug: "s1", token: "tok" });
    // `visibility` được chọn thêm từ 2026-08-16: `resolveSharedCourse` cần nó để
    // bên gọi tách khoá DRAFT ra khỏi luồng ghi danh (luật L3).
    expect(prismaMock.course.findFirst).toHaveBeenCalledWith({
      where: { slug: "s1", shareToken: "tok" },
      select: { id: true, slug: true, visibility: true },
    });
  });

  it("returns null when no course matches the token", async () => {
    prismaMock.course.findFirst.mockResolvedValue(null as never);
    expect(await resolveShareGuest("s1", "bad")).toBeNull();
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
  it("is false when token missing", async () => {
    expect(await verifyShareToken("c1", null)).toBe(false);
  });

  it("is true only when the token matches that course", async () => {
    prismaMock.course.findFirst.mockResolvedValue({ id: "c1" } as never);
    expect(await verifyShareToken("c1", "tok")).toBe(true);
    expect(prismaMock.course.findFirst).toHaveBeenCalledWith({
      where: { id: "c1", shareToken: "tok" },
      select: { id: true },
    });
  });

  it("is false when no row matches", async () => {
    prismaMock.course.findFirst.mockResolvedValue(null as never);
    expect(await verifyShareToken("c1", "tok")).toBe(false);
  });
});
