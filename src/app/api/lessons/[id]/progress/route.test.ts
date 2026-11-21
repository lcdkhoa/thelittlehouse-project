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

// This route now reads the lesson's completion requirement directly. The shared
// prisma mock does not model every delegate, so ensure these exist (findUnique
// only) before each test.
type Delegate = { findUnique: ReturnType<typeof vi.fn> };
function delegate(name: "lesson" | "submission" | "lessonProgress"): Delegate {
  const holder = prismaMock as unknown as Record<string, Partial<Delegate>>;
  const model = (holder[name] ??= {});
  model.findUnique ??= vi.fn();
  return model as Delegate;
}

/** Default lesson row: enforcement on, no quiz, no assignment. */
function lessonRow(over: Record<string, unknown> = {}) {
  return { completionEnforced: true, quiz: null, assignment: null, ...over };
}

function enrolledWithProgress() {
  prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
  prismaMock.lessonProgress.upsert.mockResolvedValue({
    lessonId: "l1",
    status: "COMPLETED",
    score: null,
    completedAt: new Date(),
  });
}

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
  delegate("lesson").findUnique.mockResolvedValue(lessonRow());
  delegate("submission").findUnique.mockResolvedValue(null);
  delegate("lessonProgress").findUnique.mockResolvedValue(null);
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

  it("rejects COMPLETED on an ASSIGNMENT lesson with no submission (400 SUBMIT_REQUIRED)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "ASSIGNMENT" }));
    delegate("lesson").findUnique.mockResolvedValue(lessonRow({ assignment: { id: "a1" } }));
    delegate("submission").findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ status: "COMPLETED" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toBe("SUBMIT_REQUIRED");
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
    expect(mockedCheckAndIssueCert).not.toHaveBeenCalled();
  });

  it("allows COMPLETED on an ASSIGNMENT lesson once a submission exists", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "ASSIGNMENT" }));
    delegate("lesson").findUnique.mockResolvedValue(lessonRow({ assignment: { id: "a1" } }));
    delegate("submission").findUnique.mockResolvedValue({ id: "s1" });
    enrolledWithProgress();

    const res = await POST(makeReq({ status: "COMPLETED" }), params);

    expect(res.status).toBe(200);
    expect(mockedCheckAndIssueCert).toHaveBeenCalledWith("u-student", "c1");
  });

  it("allows COMPLETED when the teacher disabled completionEnforced", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "ASSIGNMENT" }));
    delegate("lesson").findUnique.mockResolvedValue(
      lessonRow({ completionEnforced: false, assignment: { id: "a1" } }),
    );
    delegate("submission").findUnique.mockResolvedValue(null);
    enrolledWithProgress();

    const res = await POST(makeReq({ status: "COMPLETED" }), params);

    expect(res.status).toBe(200);
    expect(delegate("submission").findUnique).not.toHaveBeenCalled();
  });

  it("rejects COMPLETED on a VIDEO lesson with a required quiz below passing (400 QUIZ_PASS_REQUIRED)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "VIDEO" }));
    delegate("lesson").findUnique.mockResolvedValue(
      lessonRow({ quiz: { required: true, passingScore: 80 } }),
    );
    delegate("lessonProgress").findUnique.mockResolvedValue({ score: 50 });

    const res = await POST(makeReq({ status: "COMPLETED" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toBe("QUIZ_PASS_REQUIRED");
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
    expect(mockedCheckAndIssueCert).not.toHaveBeenCalled();
  });

  it("rejects COMPLETED on a VIDEO lesson with a required quiz and no progress row (400 QUIZ_PASS_REQUIRED)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "VIDEO" }));
    delegate("lesson").findUnique.mockResolvedValue(
      lessonRow({ quiz: { required: true, passingScore: 80 } }),
    );
    delegate("lessonProgress").findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ status: "COMPLETED" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("QUIZ_PASS_REQUIRED");
    expect(mockedCheckAndIssueCert).not.toHaveBeenCalled();
  });

  it("allows COMPLETED on a VIDEO lesson once the required quiz is passed", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "VIDEO" }));
    delegate("lesson").findUnique.mockResolvedValue(
      lessonRow({ quiz: { required: true, passingScore: 80 } }),
    );
    delegate("lessonProgress").findUnique.mockResolvedValue({ score: 80 });
    enrolledWithProgress();

    const res = await POST(makeReq({ status: "COMPLETED" }), params);

    expect(res.status).toBe(200);
    expect(mockedCheckAndIssueCert).toHaveBeenCalledWith("u-student", "c1");
  });

  it("allows COMPLETED on a VIDEO lesson without a quiz", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "VIDEO" }));
    delegate("lesson").findUnique.mockResolvedValue(lessonRow({ quiz: null }));
    enrolledWithProgress();

    const res = await POST(makeReq({ status: "COMPLETED" }), params);

    expect(res.status).toBe(200);
    expect(delegate("lessonProgress").findUnique).not.toHaveBeenCalled();
  });

  it("allows COMPLETED on a VIDEO lesson whose quiz is not required", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "VIDEO" }));
    delegate("lesson").findUnique.mockResolvedValue(
      lessonRow({ quiz: { required: false, passingScore: 80 } }),
    );
    enrolledWithProgress();

    const res = await POST(makeReq({ status: "COMPLETED" }), params);

    expect(res.status).toBe(200);
    expect(delegate("lessonProgress").findUnique).not.toHaveBeenCalled();
  });

  it("rejects COMPLETED on an AUDIO lesson with a required quiz below passing (400 QUIZ_PASS_REQUIRED)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "AUDIO" }));
    delegate("lesson").findUnique.mockResolvedValue(
      lessonRow({ quiz: { required: true, passingScore: 80 } }),
    );
    delegate("lessonProgress").findUnique.mockResolvedValue({ score: 20 });

    const res = await POST(makeReq({ status: "COMPLETED" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("QUIZ_PASS_REQUIRED");
  });

  it("allows COMPLETED on a READING lesson with a MANUAL rule", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    enrolledWithProgress();

    const res = await POST(makeReq({ status: "COMPLETED" }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.lessonProgress.upsert).toHaveBeenCalled();
  });

  it("ignores a client-supplied score and leaves LessonProgress.score untouched", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate());
    enrolledWithProgress();

    const res = await POST(makeReq({ status: "COMPLETED", score: 100 }), params);

    expect(res.status).toBe(200);

    const call = prismaMock.lessonProgress.upsert.mock.calls[0]?.[0] as
      { update: { score?: number }; create: { score?: number } } | undefined;
    expect(call?.update.score).toBeUndefined();
    expect(call?.create.score).toBeUndefined();
  });

  it("allows IN_PROGRESS on an ASSIGNMENT lesson without a submission (rule only applies to COMPLETED)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ type: "ASSIGNMENT" }));
    enrolledWithProgress();

    const res = await POST(makeReq({ status: "IN_PROGRESS" }), params);

    expect(res.status).toBe(200);
    expect(delegate("lesson").findUnique).not.toHaveBeenCalled();
    expect(delegate("submission").findUnique).not.toHaveBeenCalled();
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
