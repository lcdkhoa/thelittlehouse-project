import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";
import { FeatureError } from "@/lib/entitlements-core";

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
vi.mock("@/lib/entitlements", () => ({ getLimit: vi.fn(), requireWithin: vi.fn() }));
vi.mock("@/lib/cert-service", () => ({ checkAndIssueCert: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { getLimit, requireWithin } from "@/lib/entitlements";
import { checkAndIssueCert } from "@/lib/cert-service";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedGetLimit = vi.mocked(getLimit);
const mockedRequireWithin = vi.mocked(requireWithin);
const mockedCheckAndIssueCert = vi.mocked(checkAndIssueCert);

function makeReq(body?: unknown, search = ""): NextRequest {
  const url = `http://localhost/api/lessons/l1/quiz/submit${search}`;
  return {
    headers: new Headers(),
    method: "POST",
    url,
    nextUrl: new URL(url),
    json: async () => body,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

const learnerGate = {
  courseId: "c1",
  ownerId: "u-teacher",
  canView: true,
  isOwnerOrAdmin: false,
  lock: { locked: false },
};

// A plain (non-exam) QUIZ lesson with a single single-choice question.
const legacyQuiz = {
  id: "q1",
  lessonId: "l1",
  passingScore: 50,
  timeLimitSeconds: null,
  poolSize: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  lesson: { type: "QUIZ" },
  questions: [
    {
      id: "que1",
      type: "SINGLE_CHOICE",
      prompt: "2+2?",
      explanation: "math",
      points: 1,
      data: null,
      options: [
        { id: "o1", text: "4", isCorrect: true },
        { id: "o2", text: "5", isCorrect: false },
      ],
    },
  ],
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/lessons/[id]/quiz/submit", () => {
  it("grades a correct answer as 100 and marks the lesson complete", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    mockedGetLimit.mockResolvedValue(5);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.score).toBe(100);
    expect(body.data.passed).toBe(true);
    expect(mockedRequireWithin).toHaveBeenCalledOnce();
    // Completed → certificate check fires.
    expect(mockedCheckAndIssueCert).toHaveBeenCalledWith("u-stu", "c1");
  });

  it("grades a wrong answer as 0 and does not complete", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    mockedGetLimit.mockResolvedValue(5);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.score).toBe(0);
    expect(body.data.passed).toBe(false);
    expect(mockedCheckAndIssueCert).not.toHaveBeenCalled();
  });

  it("returns FEATURE_LOCKED (403) when the retry limit is exhausted", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    prismaMock.quizAttempt.count.mockResolvedValue(3);
    mockedRequireWithin.mockRejectedValue(
      new FeatureError(
        "quiz_retries",
        { key: "premium", name: "Premium" },
        { message: "Quiz attempt limit reached", limit: 3, current: 3 },
      ),
    );

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    // Grading happened but nothing was persisted.
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("previews (owner/admin) without persisting progress", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?preview=1"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.score).toBe(100);
    expect(mockedRequireWithin).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("400 when the answers map is missing (zod)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(400);
    expect(prismaMock.quiz.findUnique).not.toHaveBeenCalled();
  });

  it("404 when the lesson gate is missing", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(null);

    const res = await POST(makeReq({ answers: {} }), params);
    expect(res.status).toBe(404);
  });

  it("maps an AuthError from requireAuth to 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ answers: {} }), params);
    expect(res.status).toBe(401);
  });
});
