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
// `handleApiError` maps RateLimitError → 429, so the real class must survive the
// mock even though we stub the limiter itself out.
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {
    constructor(message = "Too many requests") {
      super(message);
      this.name = "RateLimitError";
    }
  }
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

import { POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { PLAY_TIMELINE_CAP } from "@/lib/quiz-audio-plays";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetLessonGate = vi.mocked(getLessonGate);

function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    method: "POST",
    url: "http://localhost/api/lessons/l1/quiz/audio-play",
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

/** A question whose prompt carries audio, limited to 2 plays (plain QUIZ). */
const audioQuestion = {
  id: "que1",
  data: { audioMaxPlays: 2 },
  mediaUrl: "https://cdn.example/listening.mp3",
  mediaKind: "AUDIO",
  quiz: {
    timeLimitSeconds: null,
    poolSize: null,
    shuffleQuestions: false,
    shuffleOptions: false,
    lesson: { type: "QUIZ" },
  },
};

const examAudioQuestion = {
  ...audioQuestion,
  quiz: {
    timeLimitSeconds: 600,
    poolSize: null,
    shuffleQuestions: false,
    shuffleOptions: false,
    lesson: { type: "QUIZ" },
  },
};

const student = { id: "u-stu", role: "student" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue(student as never);
  mockedAssertLearner.mockImplementation(() => {});
  mockedGetLessonGate.mockResolvedValue(learnerGate as never);
  prismaMock.question.findFirst.mockResolvedValue(audioQuestion as never);
  prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" } as never);
});

describe("POST /api/lessons/[id]/quiz/audio-play", () => {
  it("enrolled student, first play: returns the url and one play left, and PERSISTS the count", async () => {
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 1 } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.url).toBe("https://cdn.example/listening.mp3");
    expect(body.data.playsUsed).toBe(1);
    expect(body.data.remaining).toBe(1);
    expect(body.data.unlimited).toBe(false);
    // The count is server state, not a client claim.
    expect(prismaMock.quizAudioPlay.upsert).toHaveBeenCalledTimes(1);
  });

  it("no attemptId ⇒ the budget row is keyed by the empty string, never NULL", async () => {
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 1 } as never);

    await POST(makeReq({ questionId: "que1" }), params);

    const arg = prismaMock.quizAudioPlay.upsert.mock.calls[0][0] as {
      where: { userId_questionId_attemptKey: { attemptKey: string } };
    };
    expect(arg.where.userId_questionId_attemptKey.attemptKey).toBe("");
  });

  it("an attemptId on an exam QUIZ scopes the budget to that attempt (a retry gets fresh plays)", async () => {
    prismaMock.question.findFirst.mockResolvedValue(examAudioQuestion as never);
    prismaMock.quizAttempt.findFirst.mockResolvedValue({ id: "att_9" } as never);
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 1 } as never);

    await POST(makeReq({ questionId: "que1", attemptId: "att_9" }), params);

    const arg = prismaMock.quizAudioPlay.upsert.mock.calls[0][0] as {
      where: { userId_questionId_attemptKey: { attemptKey: string } };
    };
    expect(arg.where.userId_questionId_attemptKey.attemptKey).toBe("att_9");
  });

  it("budget exhausted: 403 and NO url is handed out", async () => {
    // The counter was already at the cap, so this claim takes it past it.
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 3 } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("AUDIO_PLAYS_EXHAUSTED");
    expect(JSON.stringify(body)).not.toContain("listening.mp3");
  });

  it("the last allowed play still returns the url, with 0 remaining", async () => {
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 2 } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.remaining).toBe(0);
  });

  it("an unlimited question returns the url and writes NOTHING", async () => {
    prismaMock.question.findFirst.mockResolvedValue({
      ...audioQuestion,
      data: null,
    } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.unlimited).toBe(true);
    expect(body.data.remaining).toBeNull();
    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });

  it("owner/admin (teacher preview): unlimited, and writes NOTHING", async () => {
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.unlimited).toBe(true);
    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
    // A preview must not be forced through the enrollment gate either.
    expect(prismaMock.enrollment.findUnique).not.toHaveBeenCalled();
  });

  it("a student who is not enrolled cannot claim a play", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ questionId: "que1" }), params);

    expect(res.status).toBe(403);
    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });

  it("teachers do not learn (D-150): assertLearner rejection propagates", async () => {
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "Teachers cannot take quizzes");
    });

    const res = await POST(makeReq({ questionId: "que1" }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });

  it("401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ questionId: "que1" }), params);
    expect(res.status).toBe(401);
  });

  it("404 when the lesson gate is missing", async () => {
    mockedGetLessonGate.mockResolvedValue(null);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    expect(res.status).toBe(404);
  });

  it("404 when the viewer cannot see the lesson", async () => {
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, canView: false } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    expect(res.status).toBe(404);
  });

  it("403 when the module is locked for a non-owner", async () => {
    mockedGetLessonGate.mockResolvedValue({
      ...learnerGate,
      lock: { locked: true },
    } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    expect(res.status).toBe(403);
  });

  it("404 when the question does not belong to this lesson's quiz", async () => {
    prismaMock.question.findFirst.mockResolvedValue(null);

    const res = await POST(makeReq({ questionId: "somebody-elses" }), params);
    expect(res.status).toBe(404);
  });

  it("400 when the question has no audio on its prompt", async () => {
    prismaMock.question.findFirst.mockResolvedValue({
      ...audioQuestion,
      mediaUrl: "https://cdn.example/pic.png",
      mediaKind: "IMAGE",
    } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    expect(res.status).toBe(400);
  });

  it("400 on a malformed body", async () => {
    const res = await POST(makeReq({ questionId: "" }), params);
    expect(res.status).toBe(400);
  });
});

describe("POST audio-play — play timeline (D-251)", () => {
  it("appends a timestamp to the row on each granted play", async () => {
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({
      plays: 1,
      playedAt: [new Date()],
    } as never);

    await POST(makeReq({ questionId: "que1" }), params);

    const arg = prismaMock.quizAudioPlay.upsert.mock.calls[0][0] as {
      create: { playedAt: Date[] };
      update: { playedAt: { push: Date } };
    };
    expect(arg.create.playedAt).toHaveLength(1);
    expect(arg.update.playedAt.push).toBeInstanceOf(Date);
  });

  it("trims the timeline back to the cap, keeping the earliest entries", async () => {
    const many = Array.from(
      { length: PLAY_TIMELINE_CAP + 1 },
      (_, i) => new Date(2026, 0, 1, 0, 0, i),
    );
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({
      plays: many.length,
      playedAt: many,
    } as never);

    await POST(makeReq({ questionId: "que1" }), params);

    const arg = prismaMock.quizAudioPlay.update.mock.calls[0][0] as {
      data: { playedAt: Date[] };
    };
    expect(arg.data.playedAt).toHaveLength(PLAY_TIMELINE_CAP);
    expect(arg.data.playedAt[0]).toEqual(many[0]);
  });

  it("does not trim when the timeline is within the cap", async () => {
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({
      plays: 2,
      playedAt: [new Date(), new Date()],
    } as never);

    await POST(makeReq({ questionId: "que1" }), params);

    expect(prismaMock.quizAudioPlay.update).not.toHaveBeenCalled();
  });

  it("tolerates a legacy row whose timeline column was never written", async () => {
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 1, playedAt: null } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.quizAudioPlay.update).not.toHaveBeenCalled();
  });

  it("records nothing for an unlimited question", async () => {
    prismaMock.question.findFirst.mockResolvedValue({ ...audioQuestion, data: null } as never);

    await POST(makeReq({ questionId: "que1" }), params);

    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });

  it("records nothing for an owner preview", async () => {
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);

    await POST(makeReq({ questionId: "que1" }), params);

    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });
});

describe("POST audio-play — per-attempt vs lifetime budget (#44)", () => {
  it("plain QUIZ + learner's own attemptId => 200, upsert key is '', and quizAttempt.findFirst is NOT called", async () => {
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 1 } as never);

    const res = await POST(makeReq({ questionId: "que1", attemptId: "att_own" }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.quizAttempt.findFirst).not.toHaveBeenCalled();
    const arg = prismaMock.quizAudioPlay.upsert.mock.calls[0][0] as {
      where: { userId_questionId_attemptKey: { attemptKey: string } };
    };
    expect(arg.where.userId_questionId_attemptKey.attemptKey).toBe("");
  });

  it("VIDEO lesson quiz with shuffleOptions: true and no attemptId => 200, key ''", async () => {
    prismaMock.question.findFirst.mockResolvedValue({
      ...audioQuestion,
      quiz: {
        timeLimitSeconds: null,
        poolSize: null,
        shuffleQuestions: false,
        shuffleOptions: true,
        lesson: { type: "VIDEO" },
      },
    } as never);
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 1 } as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.quizAttempt.findFirst).not.toHaveBeenCalled();
    const arg = prismaMock.quizAudioPlay.upsert.mock.calls[0][0] as {
      where: { userId_questionId_attemptKey: { attemptKey: string } };
    };
    expect(arg.where.userId_questionId_attemptKey.attemptKey).toBe("");
  });

  it("exam QUIZ + id equal to the latest attempt => 200, key = that id (query scoped to userId + lessonId, ordered createdAt desc)", async () => {
    prismaMock.question.findFirst.mockResolvedValue(examAudioQuestion as never);
    prismaMock.quizAttempt.findFirst.mockResolvedValue({ id: "att_latest" } as never);
    prismaMock.quizAudioPlay.upsert.mockResolvedValue({ plays: 1 } as never);

    const res = await POST(makeReq({ questionId: "que1", attemptId: "att_latest" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.playsUsed).toBe(1);
    expect(prismaMock.quizAttempt.findFirst).toHaveBeenCalledWith({
      where: { userId: "u-stu", lessonId: "l1" },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    const arg = prismaMock.quizAudioPlay.upsert.mock.calls[0][0] as {
      where: { userId_questionId_attemptKey: { attemptKey: string } };
    };
    expect(arg.where.userId_questionId_attemptKey.attemptKey).toBe("att_latest");
  });

  it("exam QUIZ + id of an older attempt (latest is another id) => 404, no upsert", async () => {
    prismaMock.question.findFirst.mockResolvedValue(examAudioQuestion as never);
    prismaMock.quizAttempt.findFirst.mockResolvedValue({ id: "att_newer" } as never);

    const res = await POST(makeReq({ questionId: "que1", attemptId: "att_older" }), params);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("Attempt not found");
    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });

  it("exam QUIZ + random id (no attempt at all) => 404, no upsert", async () => {
    prismaMock.question.findFirst.mockResolvedValue(examAudioQuestion as never);
    prismaMock.quizAttempt.findFirst.mockResolvedValue(null);

    const res = await POST(makeReq({ questionId: "que1", attemptId: "att_bogus" }), params);
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(body.error).toBe("Attempt not found");
    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });

  it("exam QUIZ + no id => 400, no upsert", async () => {
    prismaMock.question.findFirst.mockResolvedValue(examAudioQuestion as never);

    const res = await POST(makeReq({ questionId: "que1" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Missing attemptId for a timed/pooled quiz");
    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });

  it("owner and admin => unlimited even on exam quiz without attemptId", async () => {
    prismaMock.question.findFirst.mockResolvedValue(examAudioQuestion as never);
    for (const user of [
      { id: "u-teacher", role: "teacher" },
      { id: "u-admin", role: "admin" },
    ]) {
      mockedRequireAuth.mockResolvedValue(user as never);
      mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);

      const res = await POST(makeReq({ questionId: "que1" }), params);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.unlimited).toBe(true);
    }
    expect(prismaMock.quizAttempt.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.quizAudioPlay.upsert).not.toHaveBeenCalled();
  });
});
