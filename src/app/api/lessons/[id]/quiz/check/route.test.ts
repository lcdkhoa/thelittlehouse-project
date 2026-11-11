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
  const requireAuth = vi.fn();
  const getAuthContext = vi.fn(async () => {
    try {
      const user = await requireAuth();
      return { user: user ?? null };
    } catch {
      return { user: null };
    }
  });
  return { AuthError, requireAuth, getAuthContext };
});

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { enforceRateLimit } from "@/lib/rate-limit";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);

function makeReq(
  body?: unknown,
  url = "http://localhost/api/lessons/l1/quiz/check",
  headers: Record<string, string> = {},
): NextRequest {
  const u = new URL(url);
  return {
    headers: new Headers(headers),
    method: "POST",
    url,
    nextUrl: u,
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
  type: "SINGLE_CHOICE",
  points: 1,
  data: null,
  options: [
    { id: "o1", isCorrect: true },
    { id: "o2", isCorrect: false },
  ],
};

// A fill-in-the-blank checkpoint: two blanks, each with accepted variants. The
// teacher can timestamp one of these, so the route must grade it (it used to 400).
const fillBlankQuestion = {
  id: "que1",
  type: "FILL_BLANK",
  points: 10,
  data: {
    blanks: [{ accept: ["500", "năm trăm"] }, { accept: ["270", "hai trăm bảy mươi"] }],
  },
  options: [],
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

  it("400 when a CHOICE question has no options (nothing to grade against)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue({
      id: "que1",
      type: "SINGLE_CHOICE",
      points: 1,
      data: null,
      options: [],
    });

    const res = await POST(makeReq({ questionId: "que1", answers: [] }), params);
    expect(res.status).toBe(400);
  });

  // Regression: a FILL_BLANK (or any non-choice) checkpoint used to be rejected
  // outright — the route assumed only choice types could be timestamped, so a
  // required fill-in-the-blank checkpoint hard-blocked the video.
  it("grades a FILL_BLANK checkpoint as correct when every blank matches", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue(fillBlankQuestion);

    const res = await POST(makeReq({ questionId: "que1", answers: ["500", "270"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { correct: true } });
  });

  it("accepts a FILL_BLANK variant answer (case-insensitive, trimmed)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue(fillBlankQuestion);

    const res = await POST(
      makeReq({ questionId: "que1", answers: [" Năm Trăm ", "hai trăm bảy mươi"] }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.correct).toBe(true);
  });

  it("grades a FILL_BLANK checkpoint as wrong when a blank misses", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue(fillBlankQuestion);

    const res = await POST(makeReq({ questionId: "que1", answers: ["500", "999"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.correct).toBe(false);
  });

  it("grades a GROUP checkpoint from its composite-keyed child answers", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue({
      id: "grp1",
      type: "GROUP",
      points: 2,
      data: {
        group: {
          children: [
            {
              id: "c1",
              type: "FILL_BLANK",
              prompt: "…",
              points: 2,
              data: { blanks: [{ accept: ["42"] }] },
              options: [],
            },
          ],
        },
      },
      options: [],
    });

    const res = await POST(
      makeReq({
        questionId: "grp1",
        answers: [],
        groupAnswers: { "grp1::c1": ["42"] },
      }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.correct).toBe(true);
  });

  it("400 when the body is invalid (zod)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue(gate as never);

    const res = await POST(makeReq({ answers: ["o1"] }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.question.findFirst).not.toHaveBeenCalled();
  });

  it("maps an AuthError or unauthenticated with canView:false to 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    mockedGetLessonGate.mockResolvedValue({ ...gate, canView: false } as never);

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

  describe("Guest mode (D-443 #19, D-444)", () => {
    it("allows trial guest without token to check checkpoint question mid-video without DB writes", async () => {
      mockedRequireAuth.mockRejectedValue(new Error("no session"));
      mockedGetLessonGate.mockResolvedValue(gate as never);
      prismaMock.question.findFirst.mockResolvedValue(checkpointQuestion);

      const res = await POST(
        makeReq(
          { questionId: "que1", answers: ["o1"] },
          "http://localhost/api/lessons/l1/quiz/check",
          { "x-forwarded-for": "192.0.2.77" },
        ),
        params,
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.correct).toBe(true);

      expect(mockedEnforceRateLimit).toHaveBeenCalledWith(
        "guest-quiz-check:192.0.2.77",
        expect.objectContaining({ name: "quiz-check", limit: 60, windowSec: 60 }),
      );

      // Verify NO DB writes occurred
      expect(prismaMock.lessonProgress.create).not.toHaveBeenCalled();
      expect(prismaMock.lessonProgress.update).not.toHaveBeenCalled();
      expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    });

    it("allows guest with share token to check checkpoint question mid-video without DB writes", async () => {
      mockedRequireAuth.mockRejectedValue(new Error("no session"));
      mockedGetLessonGate.mockResolvedValue(gate as never);
      prismaMock.question.findFirst.mockResolvedValue(checkpointQuestion);

      const res = await POST(
        makeReq(
          { questionId: "que1", answers: ["o1"] },
          "http://localhost/api/lessons/l1/quiz/check?share=valid-tok",
          { "x-forwarded-for": "192.0.2.77" },
        ),
        params,
      );
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.correct).toBe(true);

      expect(mockedEnforceRateLimit).toHaveBeenCalledWith(
        "guest-quiz-check:192.0.2.77",
        expect.objectContaining({ name: "quiz-check", limit: 60, windowSec: 60 }),
      );

      // Verify NO DB writes occurred
      expect(prismaMock.lessonProgress.create).not.toHaveBeenCalled();
      expect(prismaMock.lessonProgress.update).not.toHaveBeenCalled();
      expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    });

    it("returns 401 when unauthenticated and no share token on non-trial lesson (canView: false)", async () => {
      mockedRequireAuth.mockRejectedValue(new Error("no session"));
      mockedGetLessonGate.mockResolvedValue({ ...gate, canView: false } as never);

      const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
      expect(res.status).toBe(401);
    });

    it("does not rate limit with guest prefix when authenticated user provides share token", async () => {
      mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
      mockedGetLessonGate.mockResolvedValue(gate as never);
      prismaMock.question.findFirst.mockResolvedValue(checkpointQuestion);

      const res = await POST(
        makeReq(
          { questionId: "que1", answers: ["o1"] },
          "http://localhost/api/lessons/l1/quiz/check?share=tok",
        ),
        params,
      );
      expect(res.status).toBe(200);
      expect(mockedEnforceRateLimit).not.toHaveBeenCalled();
    });
  });
});
