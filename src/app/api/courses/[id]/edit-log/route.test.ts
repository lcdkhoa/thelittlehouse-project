import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { mockRequireAuth, mockIsCourseTeacher, mockListCourseEditLog } = vi.hoisted(() => ({
  mockRequireAuth: vi.fn(),
  mockIsCourseTeacher: vi.fn(),
  mockListCourseEditLog: vi.fn(),
}));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    status: number;
    constructor(message: string, status = 401) {
      super(message);
      this.status = status;
    }
  }
  return {
    AuthError,
    requireAuth: mockRequireAuth,
    isCourseTeacher: mockIsCourseTeacher,
  };
});

vi.mock("@/lib/course-edit-log", () => ({
  listCourseEditLog: mockListCourseEditLog,
}));

import { AuthError } from "@/lib/auth";
import { GET } from "./route";

function makeReq(query = ""): NextRequest {
  const url = `http://localhost/api/courses/c1/edit-log${query ? `?${query}` : ""}`;
  return { nextUrl: new URL(url) } as unknown as NextRequest;
}

const params = Promise.resolve({ id: "c1" });

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  prismaMock.course.findUnique.mockResolvedValue({ ownerId: "owner1" } as never);
  mockIsCourseTeacher.mockResolvedValue(false);
  mockListCourseEditLog.mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: 20,
  });
});

describe("GET /api/courses/[id]/edit-log", () => {
  it("returns 401 when unauthenticated", async () => {
    mockRequireAuth.mockRejectedValue(new AuthError("Unauthorized", 401));
    const res = await GET(makeReq(), { params });
    expect(res.status).toBe(401);
  });

  it("returns 404 when course does not exist", async () => {
    mockRequireAuth.mockResolvedValue({ id: "owner1", role: "teacher" });
    prismaMock.course.findUnique.mockResolvedValue(null);
    const res = await GET(makeReq(), { params });
    expect(res.status).toBe(404);
  });

  it("returns 404 for student and teacher outside the course", async () => {
    for (const user of [
      { id: "stu1", role: "student" },
      { id: "otherTeacher", role: "teacher" },
    ]) {
      mockRequireAuth.mockResolvedValue(user);
      mockIsCourseTeacher.mockResolvedValue(false);
      const res = await GET(makeReq(), { params });
      expect(res.status).toBe(404);
      expect(mockListCourseEditLog).not.toHaveBeenCalled();
    }
  });

  it("returns 403 for accepted co-teacher", async () => {
    mockRequireAuth.mockResolvedValue({ id: "co1", role: "teacher" });
    mockIsCourseTeacher.mockResolvedValue(true);
    const res = await GET(makeReq(), { params });
    expect(res.status).toBe(403);
    expect(mockListCourseEditLog).not.toHaveBeenCalled();
  });

  it("returns 200 with viewerIsAdmin=false for course owner", async () => {
    mockRequireAuth.mockResolvedValue({ id: "owner1", role: "teacher" });
    const payload = {
      items: [
        {
          id: "l1",
          at: "2026-12-08T01:00:00.000Z",
          firstAt: "2026-12-08T01:00:00.000Z",
          count: 1,
          action: "UPDATE",
          targetType: "COURSE",
          targetLabel: "Khoá A",
          fields: ["title"],
          actor: { id: "co1", name: "Cô Lan" },
          impersonated: true,
          impersonator: null,
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    };
    mockListCourseEditLog.mockResolvedValue(payload);

    const res = await GET(makeReq(), { params });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual(payload);
    expect(mockListCourseEditLog).toHaveBeenCalledWith("c1", 1, { viewerIsAdmin: false });
  });

  it("returns 200 with viewerIsAdmin=true for admin", async () => {
    mockRequireAuth.mockResolvedValue({ id: "adm1", role: "admin" });
    const res = await GET(makeReq(), { params });
    expect(res.status).toBe(200);
    expect(mockListCourseEditLog).toHaveBeenCalledWith("c1", 1, { viewerIsAdmin: true });
  });

  it("clamps invalid page to 1 and uses last repeated page param", async () => {
    mockRequireAuth.mockResolvedValue({ id: "owner1", role: "teacher" });

    await GET(makeReq("page=abc"), { params });
    expect(mockListCourseEditLog).toHaveBeenLastCalledWith("c1", 1, { viewerIsAdmin: false });

    await GET(makeReq("page=0"), { params });
    expect(mockListCourseEditLog).toHaveBeenLastCalledWith("c1", 1, { viewerIsAdmin: false });

    await GET(makeReq("page=2&page=3"), { params });
    expect(mockListCourseEditLog).toHaveBeenLastCalledWith("c1", 3, { viewerIsAdmin: false });
  });
});
