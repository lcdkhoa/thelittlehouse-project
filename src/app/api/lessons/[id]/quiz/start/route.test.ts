import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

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
vi.mock("@/lib/entitlements", () => ({ getLimit: vi.fn() }));

import { POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { getLimit } from "@/lib/entitlements";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedGetLimit = vi.mocked(getLimit);

function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    method: "POST",
    url: "http://localhost/api/lessons/l1/quiz/start",
    json: async () => body,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

const gate = {
  courseId: "c1",
  ownerId: "u-teacher",
  canView: true,
  isOwnerOrAdmin: false,
  lock: { locked: false },
};

// A timed (exam) quiz so the start path applies.
const examQuiz = {
  id: "q1",
  lessonId: "l1",
  passingScore: 70,
  timeLimitSeconds: 600,
  poolSize: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  questions: [
    {
      id: "que1",
      type: "SINGLE_CHOICE",
      prompt: "2+2?",
      points: 1,
      atSeconds: null,
      data: null,
      options: [
        { id: "o1", text: "4" },
        { id: "o2", text: "5" },
      ],
    },
  ],
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/lessons/[id]/quiz/start", () => {
  it("consumes an attempt and returns the served questions (answer key stripped)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    mockedGetLimit.mockResolvedValue(3);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    });

    const res = await POST(makeReq({}), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.attemptId).toBe("a1");
    expect(body.data.questions[0].id).toBe("que1");
    // Options carry no isCorrect key.
    expect(body.data.questions[0].options[0]).not.toHaveProperty("isCorrect");
    expect(prismaMock.quizAttempt.create).toHaveBeenCalledOnce();
  });

  it("429 when the attempt limit is exhausted", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    mockedGetLimit.mockResolvedValue(2);
    prismaMock.quizAttempt.count.mockResolvedValue(2);

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(429);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
  });

  it("403 when the learner is not enrolled", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({}), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.error).toBe("Enroll in this course to take the quiz");
  });

  it("400 when the quiz has no exam settings", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...examQuiz,
      timeLimitSeconds: null,
      poolSize: null,
      shuffleQuestions: false,
      shuffleOptions: false,
    });

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(400);
  });

  it("404 when no quiz exists", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(404);
  });

  it("maps an AuthError (teacher blocked by assertLearner) to 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teach", role: "teacher" } as never);
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(403);
  });
});
