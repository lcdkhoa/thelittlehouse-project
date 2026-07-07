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
  return { AuthError, requireAuth: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetLessonGate = vi.mocked(getLessonGate);

function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    method: "POST",
    url: "http://localhost/api/lessons/l1/quiz/check",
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

const checkpointQuestion = {
  id: "que1",
  options: [
    { id: "o1", isCorrect: true },
    { id: "o2", isCorrect: false },
  ],
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/lessons/[id]/quiz/check", () => {
  it("returns correct:true when the selected set matches the answer key", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue(checkpointQuestion);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { correct: true } });
  });

  it("returns correct:false for a wrong selection", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue(checkpointQuestion);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o2"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.correct).toBe(false);
  });

  it("404 when the checkpoint question is not found", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue(null);

    const res = await POST(makeReq({ questionId: "nope", answers: ["o1"] }), params);
    expect(res.status).toBe(404);
  });

  it("400 when the question has no options (non-choice type)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue({ id: "que1", options: [] });

    const res = await POST(makeReq({ questionId: "que1", answers: [] }), params);
    expect(res.status).toBe(400);
  });

  it("400 when the body is invalid (zod)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);

    const res = await POST(makeReq({ answers: ["o1"] }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.question.findFirst).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requireAuth to 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();
    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
  });

  it("404 when the lesson gate is missing", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(null);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    expect(res.status).toBe(404);
  });
});
