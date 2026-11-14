import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAuth: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));
vi.mock("@/lib/gradebook", () => ({ buildGradebook: vi.fn() }));

import { GET } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { buildGradebook } from "@/lib/gradebook";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetAccess = vi.mocked(getCourseViewAccess);
const mockedBuildGradebook = vi.mocked(buildGradebook);

function makeReq(search = ""): NextRequest {
  const url = `http://test/api/courses/c1/gradebook${search}`;
  return { headers: new Headers(), nextUrl: new URL(url), url } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };
const user = { id: "u1", role: "student" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/gradebook", () => {
  it("returns the paginated teacher matrix for an owner/admin", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "l1" }],
      students: [{ user: { id: "s1" }, cells: {} }],
      totalStudents: 1,
    } as never);

    const res = await GET(makeReq("?page=1&pageSize=20"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.role).toBe("teacher");
    expect(body.data.total).toBe(1);
    expect(body.data.page).toBe(1);
    expect(mockedBuildGradebook).toHaveBeenCalledWith("c1", { skip: 0, take: 20 });
  });

  it("returns only the student's own row for a learner", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "l1" }],
      students: [{ user: { id: "u1" }, cells: {} }],
      totalStudents: 1,
    } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.role).toBe("student");
    expect(body.data.student.user.id).toBe("u1");
    expect(mockedBuildGradebook).toHaveBeenCalledWith("c1", { userIds: ["u1"] });
  });

  it("không trả dữ liệu giám sát và lọc theo danh sách cho phép cho học sinh", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: false } as never);
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "l1" }],
      students: [
        {
          user: { id: "u1" },
          cells: {
            l1: {
              itemId: "l1",
              score: 80,
              status: "submitted",
              missing: false,
              audio: null,
              foo: "bar",
              integrity: { flags: ["tab-blur"] },
              questionTimes: { q1: 12 },
              integrityReviewedAt: new Date("2026-11-01T00:00:00.000Z"),
              integrityAttemptIds: ["a1"],
            },
          },
        },
      ],
      totalStudents: 1,
    } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    const cell = body.data.student.cells.l1;

    expect(res.status).toBe(200);
    expect(cell.score).toBe(80);
    expect(cell.status).toBe("submitted");
    expect(cell.missing).toBe(false);
    expect(cell.audio).toBeNull();
    expect(cell).not.toHaveProperty("foo");
    expect(cell).not.toHaveProperty("itemId");
    expect(cell).not.toHaveProperty("integrity");
    expect(cell).not.toHaveProperty("questionTimes");
    expect(cell).not.toHaveProperty("integrityReviewedAt");
    expect(cell).not.toHaveProperty("integrityAttemptIds");
  });

  it("vẫn trả dữ liệu giám sát cho giáo viên", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ canView: true, isOwnerOrAdmin: true } as never);
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "l1" }],
      students: [
        {
          user: { id: "s1" },
          cells: { l1: { score: 80, integrity: { flags: ["tab-blur"] } } },
        },
      ],
      totalStudents: 1,
    } as never);

    const res = await GET(makeReq("?page=1&pageSize=20"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.role).toBe("teacher");
    expect(body.data.students[0].cells.l1.integrity).toEqual({ flags: ["tab-blur"] });
  });

  it("returns 404 when the viewer cannot see the course", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    mockedGetAccess.mockResolvedValue(null as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("maps an AuthError from requireAuth to 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(401);
  });
});
