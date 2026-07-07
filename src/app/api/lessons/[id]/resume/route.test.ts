import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/resume (POST). Passive resume-pointer
 * tracker: moves Enrollment.lastLessonId on an existing enrollment; owners/
 * admins/teachers are skipped silently.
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
  return { AuthError, requireAuth: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetLessonGate = vi.mocked(getLessonGate);

function makeReq(): NextRequest {
  return { headers: new Headers(), json: async () => ({}) } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };
const student = { id: "u-student", email: "s@x.com", role: "student" };

function openGate(over: Record<string, unknown> = {}) {
  return {
    courseId: "c1",
    ownerId: "u-owner",
    canView: true,
    isOwnerOrAdmin: false,
    lock: { locked: false },
    type: "READING",
    completionRule: "MANUAL",
    ...over,
  } as never;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/lessons/[id]/resume", () => {
  it("moves the resume pointer for an enrolled learner (tracked:true)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { tracked: true } });
    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: "u-student", courseId: "c1" },
      data: { lastLessonId: "l1" },
    });
  });

  it("reports tracked:false for an unenrolled viewer (count 0)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 0 });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(body.data.tracked).toBe(false);
  });

  it("skips tracking (no DB write) for an owner/admin viewer", async () => {
    mockedRequireAuth.mockResolvedValue({ ...student, role: "admin" } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: true }));

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(body).toEqual({ success: true, data: { tracked: false } });
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it("skips tracking for a teacher-role viewer", async () => {
    mockedRequireAuth.mockResolvedValue({ ...student, role: "teacher" } as never);
    mockedGetLessonGate.mockResolvedValue(openGate());

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(body.data.tracked).toBe(false);
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it("returns 403 when the module is locked", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("returns 404 when the lesson is not viewable", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ canView: false }));

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("maps an AuthError from requireAuth to 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq(), params);
    expect(res.status).toBe(401);
  });
});
