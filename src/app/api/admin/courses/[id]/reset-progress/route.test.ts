import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/admin/courses/[id]/reset-progress — wipe LessonProgress for
 * a course (optionally scoped by user/lesson), keeping enrollment. Mocks prisma,
 * auth, and the audit seam.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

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
  return { AuthError, requireAdmin: vi.fn() };
});

vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";

const mockedRequireAdmin = vi.mocked(requireAdmin);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("POST /api/admin/courses/[id]/reset-progress", () => {
  it("wipes course-wide progress (no scope)", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1" });
    prismaMock.lessonProgress.deleteMany.mockResolvedValue({ count: 12 });

    const res = await POST(makeReq({}), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ deleted: 12 });
    // Course-wide scope filters by the course relation.
    expect(prismaMock.lessonProgress.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ lesson: { module: { courseId: "c1" } } }),
      }),
    );
  });

  it("returns 404 when the course is missing", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(404);
    expect(prismaMock.lessonProgress.deleteMany).not.toHaveBeenCalled();
  });

  it("returns 404 when a scoped lesson is not in this course", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1" });
    prismaMock.lesson.findFirst.mockResolvedValue(null);

    const res = await POST(makeReq({ lessonId: "l-other" }), params);
    expect(res.status).toBe(404);
    expect(prismaMock.lessonProgress.deleteMany).not.toHaveBeenCalled();
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(403);
  });
});
