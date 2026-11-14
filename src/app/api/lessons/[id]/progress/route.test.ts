import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/progress (POST). Records progress on an
 * existing enrollment; QUIZ completion is disallowed here (graded server-side).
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
  return { AuthError, requireAuth: vi.fn(), assertLearner: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));
vi.mock("@/lib/cert-service", () => ({ checkAndIssueCert: vi.fn() }));

import { POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { checkAndIssueCert } from "@/lib/cert-service";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedCheckAndIssueCert = vi.mocked(checkAndIssueCert);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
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

describe("POST /api/lessons/[id]/progress", () => {
  it("returns 401 when unauthenticated (anon)", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    const res = await POST(makeReq({ status: "COMPLETED" }), params);
    expect(res.status).toBe(401);
  });

  it("records COMPLETED on an existing enrollment and issues a cert", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({
      lessonId: "l1",
      status: "COMPLETED",
      score: null,
      completedAt: new Date(),
    });

    const res = await POST(makeReq({ status: "COMPLETED" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("COMPLETED");
    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { userId: "u-student", courseId: "c1" },
      data: { lastLessonId: "l1" },
    });
    expect(mockedCheckAndIssueCert).toHaveBeenCalledWith("u-student", "c1");
  });

  it("rejects declaring a QUIZ lesson COMPLETED (400 — graded via quiz submit)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "QUIZ" }));

    const res = await POST(makeReq({ status: "COMPLETED" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("returns 403 when the learner is not enrolled (updateMany count 0)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 0 });

    const res = await POST(makeReq({ status: "IN_PROGRESS" }), params);
    expect(res.status).toBe(403);
    expect(mockedCheckAndIssueCert).not.toHaveBeenCalled();
  });

  it("returns 403 when the module is locked", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ lock: { locked: true } }));

    const res = await POST(makeReq({ status: "COMPLETED" }), params);
    expect(res.status).toBe(403);
  });

  it("blocks a teacher via assertLearner (403)", async () => {
    mockedRequireAuth.mockResolvedValue({ ...student, role: "teacher" } as never);
    // One-shot: vi.clearAllMocks() clears call history but not implementations,
    // so a persistent mockImplementation would leak the 403 into later tests.
    mockedAssertLearner.mockImplementationOnce(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });

    const res = await POST(makeReq({ status: "COMPLETED" }), params);
    expect(res.status).toBe(403);
    expect(mockedGetLessonGate).not.toHaveBeenCalled();
  });

  it("returns 400 on an invalid status (zod)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());

    const res = await POST(makeReq({ status: "BOGUS" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });
});
