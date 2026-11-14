import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));

import CoursesIndexPage from "./page";
import { getCurrentUser } from "@/lib/auth";

const mockGetCurrentUser = vi.mocked(getCurrentUser);

describe("CoursesIndexPage — Khách và tầm nhìn (D-443)", () => {
  beforeEach(() => {
    resetPrismaMock();
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.category.findMany.mockResolvedValue([]);
    mockGetCurrentUser.mockResolvedValue(null as never);
  });

  it("khách chưa đăng nhập: truy vấn khoá học chỉ có visibility: PUBLIC và AuthGuard allowAnonymous", async () => {
    mockGetCurrentUser.mockResolvedValue(null as never);

    const jsx = await CoursesIndexPage({ searchParams: Promise.resolve({}) });

    // AuthGuard bọc ngoài cùng có allowAnonymous: true
    expect(jsx.type).toBeDefined();
    expect(jsx.props.allowAnonymous).toBe(true);

    // Prisma course.findMany phải được gọi với baseWhere = { visibility: "PUBLIC" }
    expect(prismaMock.course.findMany).toHaveBeenCalled();
    const calls = prismaMock.course.findMany.mock.calls;
    // Lần gọi courses chính
    const mainCall = calls.find((c) => c[0]?.select && "modules" in c[0].select);
    expect(mainCall).toBeDefined();
    expect(mainCall![0].where).toEqual({
      AND: [{ visibility: "PUBLIC" }],
    });
  });

  it("khách tìm kiếm: điều kiện tìm kiếm nằm cạnh visibility: PUBLIC trong AND", async () => {
    mockGetCurrentUser.mockResolvedValue(null as never);

    await CoursesIndexPage({ searchParams: Promise.resolve({ q: "toán" }) });

    const calls = prismaMock.course.findMany.mock.calls;
    const mainCall = calls.find((c) => c[0]?.select && "modules" in c[0].select);
    expect(mainCall).toBeDefined();
    expect(mainCall![0].where.AND).toEqual([
      { visibility: "PUBLIC" },
      {
        OR: [
          { title: { contains: "toán", mode: "insensitive" } },
          { excerpt: { contains: "toán", mode: "insensitive" } },
          { description: { contains: "toán", mode: "insensitive" } },
        ],
      },
    ]);
  });
});
