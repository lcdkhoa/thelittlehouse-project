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
  const getAuthContext = vi.fn();
  const requireAuth = vi.fn(async (req) => {
    const ctx = await getAuthContext(req);
    if (!ctx?.user) throw new AuthError(401, "Authentication required");
    return ctx.user;
  });
  return { AuthError, requireAuth, getAuthContext, assertLearner: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ getLimit: vi.fn(), requireWithin: vi.fn() }));
vi.mock("@/lib/cert-service", () => ({ checkAndIssueCert: vi.fn() }));
vi.mock("@/lib/proctor-config", () => ({ getProctorPolicy: vi.fn() }));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

// The file-level transcript lookup is server-only + hits Prisma; mock it so each
// test states plainly what the audio ASSET carries (D-251).
vi.mock("@/lib/audio-transcript-server", () => ({ loadAssetTranscripts: vi.fn() }));

import { POST } from "./route";
import { getAuthContext } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { getLimit, requireWithin } from "@/lib/entitlements";
import { checkAndIssueCert } from "@/lib/cert-service";
import { getProctorPolicy } from "@/lib/proctor-config";
import { createTransactionalNotification } from "@/lib/notifications";
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedGetLessonGate = vi.mocked(getLessonGate);

// A logged-in user by default; guest tests override to null.
function asUser(user: unknown) {
  mockedGetAuthContext.mockResolvedValue({ user } as never);
}
// Retained so the many setup lines that stub these still resolve. The route no
// longer calls them (retries are a teacher-set cap now, D-226) — assertions that
// they are NOT called document that.
const mockedGetLimit = vi.mocked(getLimit);
const mockedRequireWithin = vi.mocked(requireWithin);
const mockedCheckAndIssueCert = vi.mocked(checkAndIssueCert);
const mockedGetProctorPolicy = vi.mocked(getProctorPolicy);
const mockedNotify = vi.mocked(createTransactionalNotification);
const mockedLoadAssetTranscripts = vi.mocked(loadAssetTranscripts);

function makeReq(body?: unknown, search = "", headers: Record<string, string> = {}): NextRequest {
  const url = `http://localhost/api/lessons/l1/quiz/submit${search}`;
  return {
    headers: new Headers(headers),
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
// maxAttempts null = unlimited (teacher-set cap, D-226).
const legacyQuiz = {
  id: "q1",
  lessonId: "l1",
  passingScore: 50,
  timeLimitSeconds: null,
  poolSize: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  maxAttempts: null as number | null,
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
  process.env.BETTER_AUTH_SECRET = "test-secret-at-least-32-chars-long";
  // Default: the audio FILE carries no transcript (D-251).
  mockedLoadAssetTranscripts.mockResolvedValue(new Map());
});

describe("POST /api/lessons/[id]/quiz/submit", () => {
  it("không phiên ⇒ 401 kể cả có token share và guestTicket", async () => {
    asUser(null);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(
      makeReq({ answers: { que1: ["o1"] }, guestTicket: "some-ticket" }, "?share=tok"),
      params,
    );
    expect(res.status).toBe(401);
  });

  it("có phiên, chưa ghi danh PRIVATE, ?share= hợp lệ ⇒ 404, 0 QuizAttempt", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, canView: false } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?share=tok"), params);
    expect(res.status).toBe(404);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("học sinh ghi danh gắn ?simulate=1 ⇒ vẫn ghi nhận QuizAttempt và LessonProgress (ephemeral=false)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: false } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a-real" });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?simulate=1"), params);
    expect(res.status).toBe(200);
    expect(prismaMock.quizAttempt.create).toHaveBeenCalledOnce();
    expect(prismaMock.lessonProgress.upsert).toHaveBeenCalledOnce();
  });

  it("học sinh ghi danh gắn ?preview=1 ⇒ vẫn ghi QuizAttempt và LessonProgress", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: false } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a-real" });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?preview=1"), params);
    expect(res.status).toBe(200);
    expect(prismaMock.quizAttempt.create).toHaveBeenCalledOnce();
    expect(prismaMock.lessonProgress.upsert).toHaveBeenCalledOnce();
  });

  it("chủ khoá ?simulate=1 ⇒ chấm điểm, 0 QuizAttempt, 0 LessonProgress", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?simulate=1"), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.score).toBe(100);
    expect(body.data.results[0].explanation).toBe("math");
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("admin ?simulate=1 ⇒ chấm điểm, 0 QuizAttempt, 0 LessonProgress (đồng nhất chủ khoá)", async () => {
    asUser({ id: "u-admin", role: "admin" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?simulate=1"), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.score).toBe(100);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("grades a correct answer as 100 and marks the lesson complete", async () => {
    asUser({ id: "u-stu", role: "student" });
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
    // Completed → certificate check fires.
    expect(mockedCheckAndIssueCert).toHaveBeenCalledWith("u-stu", "c1");
  });

  it("persists the submitted answers on the attempt for later review (D-220)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    mockedGetLimit.mockResolvedValue(5);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });

    await POST(makeReq({ answers: { que1: ["o1"] } }), params);

    const data = prismaMock.quizAttempt.create.mock.calls[0][0].data;
    expect(data.answers).toEqual({ que1: ["o1"] });
  });

  it("records the client-supplied durationSeconds on a legacy attempt and returns it (D-225)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    mockedGetLimit.mockResolvedValue(5);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });

    const res = await POST(makeReq({ answers: { que1: ["o1"] }, durationSeconds: 42 }), params);
    const body = await res.json();

    // Legacy attempts have no server start row → the client value is trusted.
    expect(prismaMock.quizAttempt.create.mock.calls[0][0].data.durationSeconds).toBe(42);
    expect(body.data.durationSeconds).toBe(42);
  });

  it("stores null durationSeconds when the client sends none (legacy attempt)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    mockedGetLimit.mockResolvedValue(5);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    const body = await res.json();

    expect(prismaMock.quizAttempt.create.mock.calls[0][0].data.durationSeconds).toBeNull();
    expect(body.data.durationSeconds).toBeNull();
  });

  it("grades a wrong answer as 0 and does not complete", async () => {
    asUser({ id: "u-stu", role: "student" });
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

  it("returns 429 (no upsell) when the teacher attempt cap is reached (D-226)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    // Teacher capped this quiz at 3 attempts; the learner has already used 3.
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, maxAttempts: 3 });
    prismaMock.quizAttempt.count.mockResolvedValue(3);

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    const body = await res.json();

    // Plain rate-limit — NOT a FEATURE_LOCKED upsell (retries aren't a paid gate).
    expect(res.status).toBe(429);
    expect(body.code).not.toBe("FEATURE_LOCKED");
    // Grading happened but nothing was persisted.
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("allows unlimited attempts when maxAttempts is null (D-226)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, maxAttempts: null });
    // A large prior-attempt count must NOT block when the cap is unlimited.
    prismaMock.quizAttempt.count.mockResolvedValue(999);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.lessonProgress.upsert).toHaveBeenCalled();
  });

  it("counts the just-made attempt against the cap: used < cap still persists (D-226)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, maxAttempts: 3 });
    prismaMock.quizAttempt.count.mockResolvedValue(2); // 3rd attempt allowed
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.lessonProgress.upsert).toHaveBeenCalled();
  });

  it("previews (owner/admin) without persisting progress", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?preview=1"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.score).toBe(100);
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  // Full-simulation preview (D-227): echo the client-measured time-taken so the
  // preview completed card shows the same "Time taken" a learner would see (there
  // is no persisted attempt for the server to compute it from).
  it("preview echoes the client durationSeconds for the completed card", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(
      makeReq({ answers: { que1: ["o1"] }, durationSeconds: 37 }, "?preview=1"),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.durationSeconds).toBe(37);
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("400 when the answers map is missing (zod)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(400);
    expect(prismaMock.quiz.findUnique).not.toHaveBeenCalled();
  });

  it("404 when the lesson gate is missing", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(null);

    const res = await POST(makeReq({ answers: {} }), params);
    expect(res.status).toBe(404);
  });

  it("401 when there is no user and no valid share token", async () => {
    asUser(null);
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, canView: false } as never);

    const res = await POST(makeReq({ answers: {} }), params);
    expect(res.status).toBe(401);
  });
});

describe("proctoring (D-182)", () => {
  const policy = { enabled: true as const, awayGraceSeconds: 90, pledgeText: "Đã hiểu" };

  /** Three over-grace absences → summarizeIntegrity() rates this "high". */
  const highRiskSignals = {
    awayCount: 3,
    awayTotalMs: 300_000,
    awayEvents: [
      { at: "2026-07-13T10:00:00.000Z", ms: 100_000 },
      { at: "2026-07-13T10:05:00.000Z", ms: 100_000 },
      { at: "2026-07-13T10:10:00.000Z", ms: 100_000 },
    ],
    pledgeCount: 3,
    copyCount: 2,
    pasteCount: 0,
  };

  const cleanSignals = {
    awayCount: 0,
    awayTotalMs: 0,
    awayEvents: [],
    pledgeCount: 0,
    copyCount: 0,
    pasteCount: 0,
  };

  /** Arms a plain QUIZ submission by a learner. */
  function armLearner() {
    // vi.clearAllMocks() clears calls but NOT implementations, so the quota-gate
    // rejection armed by an earlier test would leak in here. Re-arm it explicitly.
    mockedRequireWithin.mockResolvedValue(undefined);
    asUser({
      id: "u-stu",
      role: "student",
      email: "stu@example.com",
    });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    mockedGetLimit.mockResolvedValue(5);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });
  }

  it("ignores integrity signals when the course is NOT proctored", async () => {
    armLearner();
    mockedGetProctorPolicy.mockResolvedValue(null);

    const res = await POST(
      makeReq({
        answers: { que1: ["o1"] },
        integrity: highRiskSignals,
        questionTimes: { que1: 4_000 },
      }),
      params,
    );

    expect(res.status).toBe(200);
    const data = prismaMock.quizAttempt.create.mock.calls[0][0].data;
    expect(data.integrity).toBeUndefined();
    expect(data.questionTimes).toBeUndefined();
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("persists the report when the course IS proctored", async () => {
    armLearner();
    mockedGetProctorPolicy.mockResolvedValue(policy);

    const res = await POST(
      makeReq({
        answers: { que1: ["o1"] },
        integrity: cleanSignals,
        questionTimes: { que1: 4_000 },
      }),
      params,
    );

    expect(res.status).toBe(200);
    const data = prismaMock.quizAttempt.create.mock.calls[0][0].data;
    expect(data.integrity.risk).toBe("low");
    expect(data.questionTimes).toEqual({ que1: 4_000 });
  });

  it("recomputes risk server-side, ignoring a client-sent risk level", async () => {
    armLearner();
    mockedGetProctorPolicy.mockResolvedValue(policy);

    const res = await POST(
      makeReq({
        answers: { que1: ["o1"] },
        // The client claims "low" while its own signals say otherwise. The schema
        // strips `risk`; the server rates it from the signals.
        integrity: { ...highRiskSignals, risk: "low" },
      }),
      params,
    );

    expect(res.status).toBe(200);
    const data = prismaMock.quizAttempt.create.mock.calls[0][0].data;
    expect(data.integrity.risk).toBe("high");
  });

  it("notifies the course owner on a high-risk submission", async () => {
    armLearner();
    mockedGetProctorPolicy.mockResolvedValue(policy);

    await POST(makeReq({ answers: { que1: ["o1"] }, integrity: highRiskSignals }), params);

    expect(mockedNotify).toHaveBeenCalledOnce();
    expect(mockedNotify.mock.calls[0][0]).toMatchObject({ userId: "u-teacher" });
  });

  it("does not notify on a low-risk submission", async () => {
    armLearner();
    mockedGetProctorPolicy.mockResolvedValue(policy);

    await POST(makeReq({ answers: { que1: ["o1"] }, integrity: cleanSignals }), params);

    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("swallows a notification failure and still returns 200 (best-effort)", async () => {
    armLearner();
    mockedGetProctorPolicy.mockResolvedValue(policy);
    mockedNotify.mockRejectedValue(new Error("bell down"));

    const res = await POST(
      makeReq({ answers: { que1: ["o1"] }, integrity: highRiskSignals }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedNotify).toHaveBeenCalledOnce();
  });
});

// ─── Gate + persistence branches ──────────────────────────────────────────────
describe("POST /api/lessons/[id]/quiz/submit — gate & persistence branches", () => {
  beforeEach(() => {
    mockedRequireWithin.mockResolvedValue(undefined);
    mockedGetProctorPolicy.mockResolvedValue(null);
    mockedGetLimit.mockResolvedValue(5);
  });

  function armStudent(gateOver: Record<string, unknown> = {}) {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, ...gateOver } as never);
  }

  it("404 when the lesson cannot be viewed", async () => {
    armStudent({ canView: false });
    const res = await POST(makeReq({ answers: {} }), params);
    expect(res.status).toBe(404);
    expect(prismaMock.quiz.findUnique).not.toHaveBeenCalled();
  });

  it("403 when the module is locked for a non-owner", async () => {
    armStudent({ lock: { locked: true } });
    const res = await POST(makeReq({ answers: {} }), params);
    expect(res.status).toBe(403);
  });

  it("404 when the quiz row is missing", async () => {
    armStudent();
    prismaMock.quiz.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq({ answers: {} }), params);
    expect(res.status).toBe(404);
  });

  it("403 when the learner has no enrollment (count 0)", async () => {
    armStudent();
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 0 });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.error).toMatch(/Enroll/);
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("429 when the in-transaction re-check finds the cap already reached (D-226)", async () => {
    armStudent();
    // Teacher cap = 5. Pre-check count (0) passes; the tx re-check sees 5 (a racing
    // parallel submit consumed them) → RateLimitError → 429.
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, maxAttempts: 5 });
    prismaMock.quizAttempt.count.mockResolvedValueOnce(0).mockResolvedValue(5);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    expect(res.status).toBe(429);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
  });

  it("keeps a VIDEO checkpoint COMPLETED and never re-gates retries", async () => {
    armStudent();
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, lesson: { type: "VIDEO" } });
    prismaMock.lessonProgress.findUnique.mockResolvedValue({ status: "COMPLETED" });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    expect(res.status).toBe(200);
    // VIDEO: not a QUIZ → no attempt row, no retry gate.
    expect(mockedRequireWithin).not.toHaveBeenCalled();
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    const upsert = prismaMock.lessonProgress.upsert.mock.calls[0][0];
    expect(upsert.update.status).toBe("COMPLETED");
    expect(mockedCheckAndIssueCert).toHaveBeenCalled();
  });
});

describe("POST /api/lessons/[id]/quiz/submit — keep best result (D-466)", () => {
  const D0 = new Date("2026-05-01T00:00:00.000Z");

  beforeEach(() => {
    mockedRequireWithin.mockResolvedValue(undefined);
    mockedGetProctorPolicy.mockResolvedValue(null);
    mockedGetLimit.mockResolvedValue(5);
  });

  function armStudent(gateOver: Record<string, unknown> = {}) {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, ...gateOver } as never);
  }

  function armQuizSubmit() {
    armStudent();
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a-1" });
  }

  it("keeps a COMPLETED score and status when a retake scores lower", async () => {
    armQuizSubmit();
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "COMPLETED",
      score: 90,
      completedAt: D0,
    });

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.score).toBe(0);
    expect(body.data.passed).toBe(false);
    expect(body.data.lessonCompleted).toBe(true);
    const upsert = prismaMock.lessonProgress.upsert.mock.calls[0][0];
    expect(upsert.update).toEqual({ status: "COMPLETED", score: 90, completedAt: D0 });
    // The attempt row still records THIS attempt's real score.
    expect(prismaMock.quizAttempt.create.mock.calls[0][0].data.score).toBe(0);
  });

  it("raises the stored score but keeps the original completedAt", async () => {
    armQuizSubmit();
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "COMPLETED",
      score: 80,
      completedAt: D0,
    });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    const body = await res.json();
    expect(body.data.score).toBe(100);
    expect(body.data.passed).toBe(true);
    const upsert = prismaMock.lessonProgress.upsert.mock.calls[0][0];
    expect(upsert.update).toEqual({ status: "COMPLETED", score: 100, completedAt: D0 });
  });

  it("does not lower an IN_PROGRESS score or complete a failing retake", async () => {
    armQuizSubmit();
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "IN_PROGRESS",
      score: 40,
      completedAt: null,
    });

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    expect((await res.json()).data.score).toBe(0);
    const upsert = prismaMock.lessonProgress.upsert.mock.calls[0][0];
    expect(upsert.update).toEqual({ status: "IN_PROGRESS", score: 40, completedAt: null });
  });

  it("uses the attempt's own score when no progress row exists", async () => {
    armQuizSubmit();
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    const body = await res.json();
    expect(body.data.score).toBe(0);
    expect(body.data.lessonCompleted).toBe(false);
    const upsert = prismaMock.lessonProgress.upsert.mock.calls[0][0];
    expect(upsert.update).toEqual({ status: "IN_PROGRESS", score: 0, completedAt: null });
    expect(upsert.create).toMatchObject({
      userId: "u-stu",
      lessonId: "l1",
      status: "IN_PROGRESS",
      score: 0,
      completedAt: null,
    });
  });

  it("keeps a VIDEO checkpoint's best score and completion", async () => {
    armStudent();
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, lesson: { type: "VIDEO" } });
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "COMPLETED",
      score: 100,
      completedAt: D0,
    });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    expect(res.status).toBe(200);
    // VIDEO: not a QUIZ → no attempt row.
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    const upsert = prismaMock.lessonProgress.upsert.mock.calls[0][0];
    expect(upsert.update).toEqual({ status: "COMPLETED", score: 100, completedAt: D0 });
  });

  it("does not complete a VIDEO lesson when its checkpoint passes", async () => {
    armStudent();
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, lesson: { type: "VIDEO" } });
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.passed).toBe(true);
    // VIDEO completion comes from watching (/progress), not from the checkpoint,
    // so passing it must leave the lesson IN_PROGRESS (D-466).
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    const upsert = prismaMock.lessonProgress.upsert.mock.calls[0][0];
    expect(upsert.update).toEqual({ status: "IN_PROGRESS", score: 100, completedAt: null });
    expect(upsert.create).toMatchObject({ status: "IN_PROGRESS", score: 100, completedAt: null });
    expect(mockedCheckAndIssueCert).not.toHaveBeenCalled();
  });

  it("raises a VIDEO checkpoint's stored score but never completes the lesson", async () => {
    armStudent();
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, lesson: { type: "VIDEO" } });
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "IN_PROGRESS",
      score: 30,
      completedAt: null,
    });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    expect(res.status).toBe(200);
    const upsert = prismaMock.lessonProgress.upsert.mock.calls[0][0];
    expect(upsert.update).toEqual({ status: "IN_PROGRESS", score: 100, completedAt: null });
    expect(mockedCheckAndIssueCert).not.toHaveBeenCalled();
  });

  it("reads existing progress on the transaction client", async () => {
    armQuizSubmit();
    const txStub = {
      enrollment: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      lessonProgress: {
        findUnique: vi.fn().mockResolvedValue({
          status: "IN_PROGRESS",
          score: 40,
          completedAt: null,
        }),
        upsert: vi.fn().mockResolvedValue({}),
      },
      quizAttempt: {
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn().mockResolvedValue({ id: "a-1" }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    prismaMock.$transaction.mockImplementationOnce(async (cb: (tx: never) => unknown) =>
      cb(txStub as never),
    );

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    expect(res.status).toBe(200);
    expect(txStub.lessonProgress.findUnique).toHaveBeenCalledOnce();
    expect(prismaMock.lessonProgress.findUnique).not.toHaveBeenCalled();
    expect(txStub.lessonProgress.upsert).toHaveBeenCalledOnce();
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("does not read or write progress for an owner preview (ephemeral)", async () => {
    asUser({ id: "u-owner", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?preview=1"), params);
    expect(res.status).toBe(200);
    const body = await res.json();
    // The ephemeral preview must not carry the persisted-only flag.
    expect(body.data).not.toHaveProperty("lessonCompleted");
    expect(prismaMock.lessonProgress.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });
});

// ─── Exam (timed/pooled/shuffled) submission branches ─────────────────────────
describe("POST /api/lessons/[id]/quiz/submit — exam attempts", () => {
  const examQuiz = {
    ...legacyQuiz,
    timeLimitSeconds: 600,
    lesson: { type: "QUIZ" },
  };

  beforeEach(() => {
    mockedRequireWithin.mockResolvedValue(undefined);
    mockedGetProctorPolicy.mockResolvedValue(null);
    mockedGetLimit.mockResolvedValue(5);
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);
  });

  it("400 when an exam submission omits attemptId", async () => {
    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    expect(res.status).toBe(400);
  });

  it("409 when the pending attempt no longer exists", async () => {
    prismaMock.quizAttempt.findFirst.mockResolvedValue(null);
    const res = await POST(makeReq({ answers: { que1: ["o1"] }, attemptId: "a1" }), params);
    expect(res.status).toBe(409);
  });

  it("finalizes the pending attempt against its served snapshot", async () => {
    prismaMock.quizAttempt.findFirst.mockResolvedValue({
      id: "a1",
      // H2: startedAt phải là mốc TƯƠNG ĐỐI, không được cắm ngày cứng, vì route giờ so hạn giờ thật.
      startedAt: new Date(Date.now() - 60_000), // 60s trước — trong hạn 600s
      servedQuestions: [{ questionId: "que1", optionIds: ["o1", "o2"] }],
    });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(makeReq({ answers: { que1: ["o1"] }, attemptId: "a1" }), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.score).toBe(100);
    // Exam path finalizes the existing attempt, never creates a new one.
    expect(prismaMock.quizAttempt.updateMany).toHaveBeenCalledOnce();
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
  });

  // Full-simulation preview (D-227): an owner previewing a pooled/shuffled exam
  // answers only the SERVED subset. Grading must therefore restrict to the served
  // ids the client sends (there is no persisted attempt to read them from) — else
  // the unserved questions grade as wrong and the previewed score is misleading.
  it("preview grades only the served subset (servedQuestionIds), persisting nothing", async () => {
    const twoQExam = {
      ...examQuiz,
      questions: [
        legacyQuiz.questions[0], // que1 → correct o1
        {
          id: "que2",
          type: "SINGLE_CHOICE",
          prompt: "unserved",
          explanation: null,
          points: 1,
          data: null,
          options: [
            { id: "o3", text: "a", isCorrect: true },
            { id: "o4", text: "b", isCorrect: false },
          ],
        },
      ],
    };
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(twoQExam);

    const res = await POST(
      makeReq({ answers: { que1: ["o1"] }, servedQuestionIds: ["que1"] }, "?preview=1"),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    // Only que1 (served + correct) is graded → 100, not 50 (which would count
    // the unserved que2 as wrong).
    expect(body.data.score).toBe(100);
    // Preview persists nothing and never touches the pending-attempt lookup.
    expect(prismaMock.quizAttempt.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("computes durationSeconds server-side from startedAt, ignoring the client value (D-225)", async () => {
    const startedAt = new Date(Date.now() - 90_000); // 90s ago
    prismaMock.quizAttempt.findFirst.mockResolvedValue({
      id: "a1",
      startedAt,
      servedQuestions: [{ questionId: "que1", optionIds: ["o1", "o2"] }],
    });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.updateMany.mockResolvedValue({ count: 1 });

    // Client sends a bogus 5s; the trusted startedAt must win (~90s).
    const res = await POST(
      makeReq({ answers: { que1: ["o1"] }, attemptId: "a1", durationSeconds: 5 }),
      params,
    );
    const body = await res.json();

    const persisted = prismaMock.quizAttempt.updateMany.mock.calls[0][0].data.durationSeconds;
    expect(persisted).toBeGreaterThanOrEqual(89);
    expect(persisted).toBeLessThanOrEqual(95);
    expect(body.data.durationSeconds).toBe(persisted);
  });

  it("409 QUIZ_TIME_EXPIRED khi nộp quá hạn + grace, và KHÔNG ghi tiến độ (H2)", async () => {
    // 600s giới hạn, bắt đầu 2 tiếng trước ⇒ quá hạn xa.
    prismaMock.quizAttempt.findFirst.mockResolvedValue({
      id: "a1",
      startedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      servedQuestions: [{ questionId: "que1", optionIds: ["o1", "o2"] }],
    });
    prismaMock.quizAttempt.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(makeReq({ answers: { que1: ["o1"] }, attemptId: "a1" }), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.error).toBe("QUIZ_TIME_EXPIRED");
    // Attempt bị đóng lại thành 0 điểm để không nộp lại được…
    const call = prismaMock.quizAttempt.updateMany.mock.calls[0][0];
    expect(call.where).toMatchObject({ id: "a1", score: null });
    expect(call.data).toMatchObject({ score: 0, passed: false });
    // …nhưng KHÔNG có tiến độ, KHÔNG có chứng chỉ.
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
    expect(mockedCheckAndIssueCert).not.toHaveBeenCalled();
  });

  it("vẫn chấm bình thường khi nộp trong khoảng ân hạn (H2)", async () => {
    // Hết giờ 30s trước → còn trong grace 120s.
    prismaMock.quizAttempt.findFirst.mockResolvedValue({
      id: "a1",
      startedAt: new Date(Date.now() - (600 + 30) * 1000),
      servedQuestions: [{ questionId: "que1", optionIds: ["o1", "o2"] }],
    });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(makeReq({ answers: { que1: ["o1"] }, attemptId: "a1" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.score).toBe(100);
  });

  it("owner xem trước KHÔNG bị chặn bởi hạn giờ (không có attempt để so) (H2)", async () => {
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    asUser({ id: "u-teacher", role: "teacher" });

    const res = await POST(
      makeReq({ answers: { que1: ["o1"] }, servedQuestionIds: ["que1"] }, "?preview=1"),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });
});

// D-251: submitting IS the reveal moment for an `after_submit` transcript, so it
// rides the same channel as `explanation` — but only on the PERSISTED path. The
// ephemeral (guest/preview) path now returns the key-free public shape instead
// (H5, D-464), so a guest is checked here for the OPPOSITE: the reveal withheld.
describe("POST /api/lessons/[id]/quiz/submit — audio transcript (D-251)", () => {
  const TEXT = "Woman: Good morning.";

  const audioQuiz = (data: unknown) => ({
    ...legacyQuiz,
    questions: [
      {
        id: "que1",
        type: "SINGLE_CHOICE",
        prompt: "What did you hear?",
        explanation: "e",
        points: 1,
        data,
        mediaUrl: "https://cdn.example/listening.mp3",
        mediaKind: "AUDIO",
        options: [
          { id: "o1", text: "A", isCorrect: true },
          { id: "o2", text: "B", isCorrect: false },
        ],
      },
    ],
  });

  function seedLearner() {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    mockedGetProctorPolicy.mockResolvedValue(null);
    mockedGetLimit.mockResolvedValue(5);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });
  }

  async function submit() {
    return (await (await POST(makeReq({ answers: { que1: ["o1"] } }), params)).json()) as {
      data: { results: { audioTranscript?: string | null }[] };
    };
  }

  it("reveals an after_submit transcript in the graded results", async () => {
    seedLearner();
    prismaMock.quiz.findUnique.mockResolvedValue(audioQuiz({ audioTranscript: TEXT }));

    const body = await submit();

    expect(body.data.results[0].audioTranscript).toBe(TEXT);
  });

  it("falls back to the file-level transcript", async () => {
    seedLearner();
    prismaMock.quiz.findUnique.mockResolvedValue(audioQuiz({}));
    mockedLoadAssetTranscripts.mockResolvedValue(
      new Map([["https://cdn.example/listening.mp3", "From the file"]]),
    );

    const body = await submit();

    expect(body.data.results[0].audioTranscript).toBe("From the file");
  });

  it("returns null for an audio question with no transcript anywhere", async () => {
    seedLearner();
    prismaMock.quiz.findUnique.mockResolvedValue(audioQuiz({}));

    const body = await submit();

    expect(body.data.results[0].audioTranscript).toBeNull();
  });

  it("omits the field for a question with no audio", async () => {
    seedLearner();
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const body = await submit();

    expect(body.data.results[0].audioTranscript).toBeUndefined();
  });
});

// ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────────
describe("POST /api/lessons/[id]/quiz/submit — simulate (D-349)", () => {
  it("truyền cờ simulate xuống getLessonGate", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    await POST(makeReq({ answers: {} }, "?preview=1&simulate=1"), params);
    expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", expect.anything(), { simulate: true });
  });

  it("từ chối chấm bài của module đang khoá khi mô phỏng", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({
      ...learnerGate,
      isOwnerOrAdmin: true,
      lock: { locked: true, reasons: ["schedule_before"] },
    } as never);

    const res = await POST(makeReq({ answers: {} }, "?preview=1&simulate=1"), params);
    expect(res.status).toBe(403);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("chủ khóa KHÔNG mô phỏng vẫn chấm được trên module khoá (D-227 không hồi quy)", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({
      ...learnerGate,
      isOwnerOrAdmin: true,
      lock: { locked: true, reasons: ["schedule_before"] },
    } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: {} }, "?preview=1"), params);
    expect(res.status).toBe(200);
  });
});

// ─── H5 (D-464) + #43: ephemeral preview/simulate answer-key rules ────────────
describe("POST /api/lessons/[id]/quiz/submit — ephemeral preview/simulate answer-key rules", () => {
  beforeEach(() => {
    mockedGetProctorPolicy.mockResolvedValue(null);
    mockedRequireWithin.mockResolvedValue(undefined);
    mockedGetLimit.mockResolvedValue(5);
  });

  it("owner preview=1 on passing quiz returns the full answer key (D-227)", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?preview=1"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    const first = body.data.results[0];
    expect(first.correctOptionIds).toEqual(["o1"]);
    expect(first.explanation).toBe("math");
    expect(first.keyHidden).toBeUndefined();
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("admin preview=1 on failed required quiz strips the answer key (#43)", async () => {
    asUser({ id: "u-admin", role: "admin" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }, "?preview=1"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.results[0].correct).toBe(false);
    expect(body.data.results[0].correctOptionIds).toEqual([]);
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("a learner without preview=1 who has canView takes the persisted path unchanged", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    // Still persists…
    expect(prismaMock.lessonProgress.upsert).toHaveBeenCalled();
    expect(prismaMock.quizAttempt.create).toHaveBeenCalledOnce();
    // …and the learner still gets the reveal after submitting.
    expect(body.data.results[0].correctOptionIds).toEqual(["o1"]);
    expect(body.data.results[0].explanation).toBe("math");
  });
});

// ─── Per-question snapshot + retake reflection (spec 2026-11-24 §6.4) ─────────
describe("POST /api/lessons/[id]/quiz/submit — questionResults & retakeReflection", () => {
  const SNAPSHOT = [
    {
      questionId: "que1",
      order: "1",
      type: "SINGLE_CHOICE",
      chosen: "A",
      correct: "A",
      isCorrect: true,
    },
  ];

  beforeEach(() => {
    mockedRequireWithin.mockResolvedValue(undefined);
    mockedGetProctorPolicy.mockResolvedValue(null);
    mockedGetLimit.mockResolvedValue(5);
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });
    prismaMock.quizAttempt.updateMany.mockResolvedValue({ count: 1 });
  });

  it("lưu questionResults lên lượt (bài thường)", async () => {
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    await POST(makeReq({ answers: { que1: ["o1"] } }), params);

    const data = prismaMock.quizAttempt.create.mock.calls[0][0].data;
    expect(data.questionResults).toEqual(SNAPSHOT);
  });

  it("lưu questionResults lên lượt bài thi (updateMany)", async () => {
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, timeLimitSeconds: 600 });
    prismaMock.quizAttempt.findFirst.mockResolvedValue({
      id: "a1",
      startedAt: new Date(Date.now() - 60_000),
      servedQuestions: [{ questionId: "que1", optionIds: ["o1", "o2"] }],
    });

    await POST(makeReq({ answers: { que1: ["o1"] }, attemptId: "a1" }), params);

    const data = prismaMock.quizAttempt.updateMany.mock.calls[0][0].data;
    expect(data.questionResults).toEqual(SNAPSHOT);
  });

  it("preview không lưu gì", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(legacyQuiz);

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }, "?preview=1"), params);
    expect(res.status).toBe(200);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    expect(prismaMock.quizAttempt.updateMany).not.toHaveBeenCalled();
  });

  it("retakeReflection lưu khi cờ bật và đã có lượt chấm trước", async () => {
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, askRetakeReflection: true });
    prismaMock.quizAttempt.count.mockResolvedValue(1);

    await POST(
      makeReq({ answers: { que1: ["o1"] }, retakeReflection: "  Hay quá, đọc kỹ hơn nhé  " }),
      params,
    );

    const data = prismaMock.quizAttempt.create.mock.calls[0][0].data;
    expect(data.retakeReflection).toBe("Hay quá, đọc kỹ hơn nhé");
  });

  it("bỏ retakeReflection ở lượt đầu", async () => {
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, askRetakeReflection: true });
    prismaMock.quizAttempt.count.mockResolvedValue(0);

    await POST(makeReq({ answers: { que1: ["o1"] }, retakeReflection: "lượt đầu" }), params);

    expect(prismaMock.quizAttempt.create.mock.calls[0][0].data.retakeReflection).toBeNull();
  });

  it("bỏ khi cờ tắt", async () => {
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, askRetakeReflection: false });
    prismaMock.quizAttempt.count.mockResolvedValue(1);

    await POST(makeReq({ answers: { que1: ["o1"] }, retakeReflection: "vẫn gửi" }), params);

    expect(prismaMock.quizAttempt.create.mock.calls[0][0].data.retakeReflection).toBeNull();
  });

  it("trim + rỗng ⇒ null", async () => {
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, askRetakeReflection: true });
    prismaMock.quizAttempt.count.mockResolvedValue(1);

    await POST(makeReq({ answers: { que1: ["o1"] }, retakeReflection: "   " }), params);

    expect(prismaMock.quizAttempt.create.mock.calls[0][0].data.retakeReflection).toBeNull();
  });

  it("response không chứa questionResults", async () => {
    prismaMock.quiz.findUnique.mockResolvedValue({ ...legacyQuiz, askRetakeReflection: true });
    prismaMock.quizAttempt.count.mockResolvedValue(1);

    const res = await POST(
      makeReq({ answers: { que1: ["o1"] }, retakeReflection: "ghi chú" }),
      params,
    );
    const body = await res.json();

    expect(body.data).not.toHaveProperty("questionResults");
    expect(body.data).not.toHaveProperty("retakeReflection");
  });

  it("retakeReflection 2001 ký tự ⇒ 400", async () => {
    const res = await POST(
      makeReq({ answers: { que1: ["o1"] }, retakeReflection: "a".repeat(2001) }),
      params,
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(typeof body.fields.retakeReflection).toBe("string");
    expect(body.fields.retakeReflection.length).toBeGreaterThan(0);
    expect(prismaMock.quiz.findUnique).not.toHaveBeenCalled();
  });
});

// ─── #43: Answer-key redaction when reviewAllowed is false ───────────────────
describe("POST /api/lessons/[id]/quiz/submit — answer-key redaction (#43)", () => {
  function setupStudent(existingStatus: "COMPLETED" | "IN_PROGRESS" | null = null) {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    mockedGetProctorPolicy.mockResolvedValue(null);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.lessonProgress.findUnique.mockResolvedValue(
      existingStatus ? { status: existingStatus, score: 40, completedAt: null } : null,
    );
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1" });
  }

  it("1. student, required QUIZ, fail, not completed before => strips answer key, keeps correct", async () => {
    setupStudent(null);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...legacyQuiz,
      lesson: { type: "QUIZ", optional: false },
    });

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.passed).toBe(false);
    expect(body.data.results[0]).toEqual({
      questionId: "que1",
      correct: false,
      earned: 0,
      points: 1,
      correctOptionIds: [],
    });
    expect(body.data.results[0]).not.toHaveProperty("explanation");
  });

  it("2. student, required QUIZ, pass => answer key present", async () => {
    setupStudent(null);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...legacyQuiz,
      lesson: { type: "QUIZ", optional: false },
    });

    const res = await POST(makeReq({ answers: { que1: ["o1"] } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.passed).toBe(true);
    expect(body.data.results[0].correctOptionIds).toEqual(["o1"]);
    expect(body.data.results[0].explanation).toBe("math");
  });

  it("3. student, optional QUIZ, fail => answer key present", async () => {
    setupStudent(null);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...legacyQuiz,
      lesson: { type: "QUIZ", optional: true },
    });

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.passed).toBe(false);
    expect(body.data.results[0].correctOptionIds).toEqual(["o1"]);
    expect(body.data.results[0].explanation).toBe("math");
  });

  it("4. student, required QUIZ, fail, lesson already COMPLETED (D-466) => answer key present", async () => {
    setupStudent("COMPLETED");
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...legacyQuiz,
      lesson: { type: "QUIZ", optional: false },
    });

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.passed).toBe(false);
    expect(body.data.lessonCompleted).toBe(true);
    expect(body.data.results[0].correctOptionIds).toEqual(["o1"]);
    expect(body.data.results[0].explanation).toBe("math");
  });

  it("5. student, VIDEO checkpoint, fail => answer key present", async () => {
    setupStudent(null);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...legacyQuiz,
      lesson: { type: "VIDEO", optional: false },
    });

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.passed).toBe(false);
    expect(body.data.results[0].correctOptionIds).toEqual(["o1"]);
    expect(body.data.results[0].explanation).toBe("math");
  });

  it("6. owner preview=1, required QUIZ, fail => no key; pass => key", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...legacyQuiz,
      lesson: { type: "QUIZ", optional: false },
    });

    const failRes = await POST(makeReq({ answers: { que1: ["o2"] } }, "?preview=1"), params);
    const failBody = await failRes.json();
    expect(failRes.status).toBe(200);
    expect(failBody.data.passed).toBe(false);
    expect(failBody.data.results[0].correctOptionIds).toEqual([]);
    expect(failBody.data.results[0]).not.toHaveProperty("explanation");

    const passRes = await POST(makeReq({ answers: { que1: ["o1"] } }, "?preview=1"), params);
    const passBody = await passRes.json();
    expect(passRes.status).toBe(200);
    expect(passBody.data.passed).toBe(true);
    expect(passBody.data.results[0].correctOptionIds).toEqual(["o1"]);
    expect(passBody.data.results[0].explanation).toBe("math");
  });

  it("6b. owner simulate=1, required QUIZ, fail => no key", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...legacyQuiz,
      lesson: { type: "QUIZ", optional: false },
    });

    const res = await POST(makeReq({ answers: { que1: ["o2"] } }, "?simulate=1"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.passed).toBe(false);
    expect(body.data.results[0].correctOptionIds).toEqual([]);
    expect(body.data.results[0]).not.toHaveProperty("explanation");
    expect(prismaMock.lessonProgress.upsert).not.toHaveBeenCalled();
  });

  it("7. GROUP question on a failed required quiz => children carry no key fields", async () => {
    setupStudent(null);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...legacyQuiz,
      lesson: { type: "QUIZ", optional: false },
      questions: [
        {
          id: "q-grp",
          type: "GROUP",
          prompt: "Group",
          explanation: "Group exp",
          points: 2,
          data: {
            group: {
              children: [
                {
                  id: "c1",
                  type: "SINGLE_CHOICE",
                  prompt: "Child 1",
                  points: 1,
                  explanation: "Child exp",
                  data: {
                    options: [
                      { key: "k1", text: "Yes", isCorrect: true },
                      { key: "k2", text: "No", isCorrect: false },
                    ],
                  },
                },
                {
                  id: "c2",
                  type: "FILL_BLANK",
                  prompt: "Child 2",
                  points: 1,
                  data: { blanks: [{ accept: ["ans"] }] },
                },
              ],
            },
          },
          options: [],
        },
      ],
    });

    const res = await POST(
      makeReq({ answers: { "q-grp::c1": ["k2"], "q-grp::c2": ["wrong"] } }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.passed).toBe(false);
    expect(body.data.results[0]).toEqual({
      questionId: "q-grp",
      correct: false,
      earned: 0,
      points: 2,
      correctOptionIds: [],
      group: {
        children: [
          {
            childId: "c1",
            type: "SINGLE_CHOICE",
            prompt: "Child 1",
            correct: false,
            earned: 0,
            points: 1,
          },
          {
            childId: "c2",
            type: "FILL_BLANK",
            prompt: "Child 2",
            correct: false,
            earned: 0,
            points: 1,
          },
        ],
      },
    });
  });
});
