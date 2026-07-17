import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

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
  return {
    AuthError,
    getAuthContext: vi.fn(),
    requirePermission: vi.fn(),
  };
});

vi.mock("@/lib/course-access", () => ({
  getLessonContext: vi.fn(),
  getLessonGate: vi.fn(),
}));

vi.mock("@/lib/entitlements", () => ({ requireFeature: vi.fn(), requireFeatureForTier: vi.fn() }));

import { DELETE, GET, PUT } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { requireFeature, requireFeatureForTier } from "@/lib/entitlements";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedRequireFeature = vi.mocked(requireFeature);
const mockedRequireFeatureForTier = vi.mocked(requireFeatureForTier);

function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    method: "PUT",
    url: "http://localhost/api/lessons/l1/quiz",
    json: async () => body,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

const ownerGate = {
  courseId: "c1",
  ownerId: "u-teacher",
  canView: true,
  isOwnerOrAdmin: true,
  lock: { locked: false },
};

const learnerGate = {
  courseId: "c1",
  ownerId: "u-teacher",
  canView: true,
  isOwnerOrAdmin: false,
  lock: { locked: false },
};

const lessonCtx = { lessonId: "l1", moduleId: "m1", courseId: "c1", ownerId: "u-teacher" };

const sampleQuiz = {
  id: "q1",
  lessonId: "l1",
  passingScore: 70,
  required: true,
  questions: [
    {
      id: "que1",
      type: "SINGLE_CHOICE",
      prompt: "2+2?",
      explanation: "math",
      points: 1,
      data: null,
      options: [
        { id: "o1", text: "4", isCorrect: true, sortOrder: 0 },
        { id: "o2", text: "5", isCorrect: false, sortOrder: 1 },
      ],
    },
  ],
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/lessons/[id]/quiz", () => {
  it("returns the full quiz (answer key included) for the owner", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-teacher", role: "teacher" } } as never);
    mockedGetLessonGate.mockResolvedValue(ownerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    // Owner keeps isCorrect on options.
    expect(body.data.questions[0].options[0].isCorrect).toBe(true);
  });

  it("strips the answer key for a learner", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.questions[0].options[0]).not.toHaveProperty("isCorrect");
    expect(body.data.questions[0].explanation).toBeNull();
  });

  it("returns null when no quiz exists", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(ownerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: null });
  });

  it("404 when the lesson gate is missing", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("403 when the module is locked for a non-owner", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue({
      ...learnerGate,
      lock: { locked: true },
    } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.error).toBe("This module is locked");
  });
});

describe("PUT /api/lessons/[id]/quiz", () => {
  const validBody = {
    passingScore: 70,
    required: true,
    questions: [
      {
        prompt: "2+2?",
        type: "SINGLE_CHOICE",
        points: 1,
        options: [
          { text: "4", isCorrect: true },
          { text: "5", isCorrect: false },
        ],
      },
    ],
  };

  it("upserts the quiz and returns ok", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const res = await PUT(makeReq(validBody), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { ok: true } });
    expect(prismaMock.quiz.upsert).toHaveBeenCalledOnce();
    // No media/chart/random → no feature gate.
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  // Course-scoped capabilities resolve on the course OWNER's tier (D-152) — the
  // owner pays for what their course can contain. requirePermission lets an
  // ACCEPTED co-teacher through (no requireOwner), so gating on the actor means a
  // free-tier co-teacher cannot save ANY edit to a quiz whose media the Ultra
  // owner already paid for — and, in reverse, an Ultra co-teacher could add
  // Ultra-only content to a Premium owner's course.
  // PROVEN RED 2026-07-17, awaiting the owner's decision on which tier should
  // decide an authoring capability — the course's (owner) or the author's (actor).
  // Unskip when that is settled; do NOT delete.
  it.skip("gates quiz media on the course OWNER's tier, not the editing co-teacher's", async () => {
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "ultra" } as never);
    // A free-tier co-teacher is doing the editing.
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-coteacher", role: "teacher", tier: "free" },
    } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const mediaBody = {
      ...validBody,
      questions: [
        {
          ...validBody.questions[0],
          mediaUrl: "https://cdn.example.com/q.png",
          mediaKind: "IMAGE",
        },
      ],
    };

    const res = await PUT(makeReq(mediaBody), params);

    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledWith("ultra", "quiz_media");
    // The actor's own tier must never decide a course-scoped capability.
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("404 when the lesson does not exist", async () => {
    mockedGetLessonContext.mockResolvedValue(null);

    const res = await PUT(makeReq(validBody), params);
    expect(res.status).toBe(404);
    expect(prismaMock.quiz.upsert).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PUT(makeReq(validBody), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });

  it("400 when the questions array is empty (zod)", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);

    const res = await PUT(makeReq({ passingScore: 70, required: true, questions: [] }), params);
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(prismaMock.quiz.upsert).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/lessons/[id]/quiz", () => {
  it("deletes the quiz idempotently", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.deleteMany.mockResolvedValue({ count: 1 });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { ok: true } });
    expect(prismaMock.quiz.deleteMany).toHaveBeenCalledWith({ where: { lessonId: "l1" } });
  });

  it("404 when the lesson does not exist", async () => {
    mockedGetLessonContext.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });
});
