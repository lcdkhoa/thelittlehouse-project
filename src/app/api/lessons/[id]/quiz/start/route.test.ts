import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  return { AuthError, requireAuth: vi.fn(), getAuthContext: vi.fn(), assertLearner: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ getLimit: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ verifyShareToken: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

// The file-level transcript lookup is server-only + hits Prisma; mock it so each
// test states plainly what the audio ASSET carries (D-251).
vi.mock("@/lib/audio-transcript-server", () => ({ loadAssetTranscripts: vi.fn() }));

import { POST } from "./route";
import { AuthError, assertLearner, getAuthContext } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { getLimit } from "@/lib/entitlements";
import { verifyShareToken } from "@/lib/share-access";
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyGuest } from "@/lib/guest-sign";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedGetLimit = vi.mocked(getLimit);
const mockedVerifyShareToken = vi.mocked(verifyShareToken);
const mockedLoadAssetTranscripts = vi.mocked(loadAssetTranscripts);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);

// A logged-in user by default; guest tests override to { user: null }.
function asUser(user: unknown) {
  mockedGetAuthContext.mockResolvedValue({ user } as never);
}

function makeReq(body?: unknown, search = "", headers: Record<string, string> = {}): NextRequest {
  const url = `http://localhost/api/lessons/l1/quiz/start${search}`;
  return {
    headers: new Headers(headers),
    method: "POST",
    url,
    nextUrl: new URL(url),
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
// maxAttempts null = unlimited (teacher-set cap, D-226).
const examQuiz = {
  id: "q1",
  lessonId: "l1",
  passingScore: 70,
  timeLimitSeconds: 600,
  poolSize: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  maxAttempts: null as number | null,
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
  process.env.BETTER_AUTH_SECRET = "test-secret-at-least-32-chars-long";
  // Default: this learner has spent no audio plays on any question (D-250). The
  // lazily-built prisma mock returns `undefined` for an unstubbed call, which would
  // break the .map that builds the per-question budget.
  prismaMock.quizAudioPlay.findMany.mockResolvedValue([]);
  // Default: the audio FILE carries no transcript (D-251).
  mockedLoadAssetTranscripts.mockResolvedValue(new Map());
});

afterEach(() => {
  delete process.env.BETTER_AUTH_SECRET;
  vi.restoreAllMocks();
});

describe("POST /api/lessons/[id]/quiz/start", () => {
  it("consumes an attempt and returns the served questions (answer key stripped)", async () => {
    asUser({ id: "u-stu", role: "student" });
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

  it("429 when the teacher attempt cap is exhausted (D-226)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    // Teacher capped this exam at 2 attempts; the learner has already used 2.
    prismaMock.quiz.findUnique.mockResolvedValue({ ...examQuiz, maxAttempts: 2 });
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.quizAttempt.count.mockResolvedValue(2);

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(429);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
  });

  it("allows a fresh start when maxAttempts is null despite many prior attempts (D-226)", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue({ ...examQuiz, maxAttempts: null });
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.quizAttempt.count.mockResolvedValue(50);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    });

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(200);
    expect(prismaMock.quizAttempt.create).toHaveBeenCalledOnce();
  });

  it("403 when the learner is not enrolled", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);
    prismaMock.enrollment.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({}), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.error).toBe("Enroll in this course to take the quiz");
  });

  it("400 when the quiz has no exam settings", async () => {
    asUser({ id: "u-stu", role: "student" });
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
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(404);
  });

  it("maps an AuthError (teacher blocked by assertLearner) to 403", async () => {
    asUser({ id: "u-teach", role: "teacher" });
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(403);
  });

  // The exam serve path hand-rolls per-type stripping that had drifted from the
  // canonical non-exam GET, silently dropping learner-facing fields: a math
  // FILL_BLANK lost its `mathBlanks` flag (→ plain text input instead of the math
  // editor), and quiz_media images on choice options / matching pairs were
  // dropped (→ media questions unanswerable inside a timed exam).
  const richQuiz = {
    ...examQuiz,
    questions: [
      {
        id: "qfill",
        type: "FILL_BLANK",
        prompt: "x = <1>",
        points: 1,
        atSeconds: null,
        data: { blanks: [{ accept: ["$\\frac12$"] }] },
        options: [],
      },
      {
        id: "qchoice",
        type: "SINGLE_CHOICE",
        prompt: "Which picture?",
        points: 1,
        atSeconds: null,
        // Media attached to the QUESTION PROMPT itself (not an option) — the
        // teacher's screenshot/diagram that the question is about.
        mediaUrl: "https://img/prompt.png",
        mediaKind: "IMAGE",
        data: null,
        options: [
          { id: "o1", text: "A", mediaUrl: "https://img/a.png", mediaKind: "IMAGE" },
          { id: "o2", text: "B", mediaUrl: null, mediaKind: null },
        ],
      },
      {
        id: "qmatch",
        type: "MATCHING",
        prompt: "Match",
        points: 1,
        atSeconds: null,
        data: {
          pairs: [
            {
              left: "L1",
              right: "R1",
              leftMedia: { url: "https://img/l1.png", kind: "IMAGE" },
              rightMedia: { url: "https://img/r1.png", kind: "IMAGE" },
            },
          ],
        },
        options: [],
      },
    ],
  };

  async function startRich() {
    mockedAssertLearner.mockImplementation(() => {});
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(richQuiz);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    mockedGetLimit.mockResolvedValue(3);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    });
    const res = await POST(makeReq({}), params);
    const body = await res.json();
    return body.data.questions as Array<{
      id: string;
      options: unknown[];
      data: unknown;
      mediaUrl?: string | null;
      mediaKind?: string | null;
    }>;
  }

  it("flags a math FILL_BLANK with mathBlanks so the learner gets a math input", async () => {
    const qs = await startRich();
    const fill = qs.find((q) => q.id === "qfill")!;
    expect((fill.data as { mathBlanks?: boolean[] }).mathBlanks).toEqual([true]);
  });

  it("keeps quiz_media on choice options in the served exam payload", async () => {
    const qs = await startRich();
    const choice = qs.find((q) => q.id === "qchoice")!;
    expect(choice.options[0]).toMatchObject({
      id: "o1",
      text: "A",
      mediaUrl: "https://img/a.png",
      mediaKind: "IMAGE",
    });
  });

  it("keeps quiz_media on the question PROMPT in the served exam payload", async () => {
    const qs = await startRich();
    const choice = qs.find((q) => q.id === "qchoice")!;
    // The prompt's own image must survive the exam serve — a student attempt drew
    // a blank where the teacher preview showed the picture (the reported bug).
    expect(choice.mediaUrl).toBe("https://img/prompt.png");
    expect(choice.mediaKind).toBe("IMAGE");
  });

  it("keeps quiz_media on matching pairs in the served exam payload", async () => {
    const qs = await startRich();
    const match = qs.find((q) => q.id === "qmatch")!;
    const d = match.data as { leftsMedia?: unknown[]; rightsMedia?: unknown[] };
    expect(d.leftsMedia).toEqual([{ url: "https://img/l1.png", kind: "IMAGE" }]);
    expect(d.rightsMedia).toEqual([{ url: "https://img/r1.png", kind: "IMAGE" }]);
  });

  // D-249 + D-213: a real (exam) attempt and the teacher's GET walk DIFFERENT code
  // paths, so the distractor answers must be proven on THIS path too — that split is
  // exactly how the D-213 missing-image bug survived its tests.
  it("shuffles ORDERING items for a student's exam attempt without leaking authored order", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    mockedAssertLearner.mockImplementation(() => {});
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    mockedGetLimit.mockResolvedValue(3);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    } as never);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...examQuiz,
      questions: [
        {
          id: "qord",
          type: "ORDERING",
          prompt: "Order the steps",
          points: 2,
          atSeconds: null,
          data: {
            ordering: {
              items: ["alpha", "beta", "gamma"],
              partialCredit: true,
            },
          },
          options: [],
        },
      ],
    } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" } as never);

    const res = await POST(makeReq({}), params);
    const body = await res.json();
    expect(res.status).toBe(200);

    const ordering = body.data.questions[0].data.ordering as {
      items: string[];
      partialCredit: boolean;
    };
    expect(ordering.partialCredit).toBe(true);
    expect([...ordering.items].sort()).toEqual(["alpha", "beta", "gamma"]);
    expect(ordering.items).toEqual(["beta", "gamma", "alpha"]);
  });

  it("serves MATCHING distractors + matchStyle to a student's exam attempt", async () => {
    mockedAssertLearner.mockImplementation(() => {});
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    mockedGetLimit.mockResolvedValue(3);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    } as never);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...examQuiz,
      questions: [
        {
          id: "qmatch",
          type: "MATCHING",
          prompt: "Four speakers",
          points: 1,
          atSeconds: null,
          data: {
            pairs: [
              { left: "Speaker A", right: "watch films" },
              { left: "Speaker B", right: "buy groceries online" },
            ],
            extraRights: ["listen to the radio", "complete assignments"],
            matchStyle: "dropdown",
          },
          options: [],
        },
      ],
    } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" } as never);

    const res = await POST(makeReq({}), params);
    const body = await res.json();
    expect(res.status).toBe(200);

    const d = body.data.questions[0].data as {
      lefts: string[];
      rights: string[];
      rightsMedia: unknown[];
      matchStyle: string;
      pairs?: unknown;
    };
    // 2 rows, 4 answers: two of them are distractors that match no row.
    expect(d.lefts).toEqual(["Speaker A", "Speaker B"]);
    expect([...d.rights].sort()).toEqual([
      "buy groceries online",
      "complete assignments",
      "listen to the radio",
      "watch films",
    ]);
    expect(d.rightsMedia).toHaveLength(4);
    expect(d.matchStyle).toBe("dropdown");
    // The answer key never ships to a learner.
    expect(d.pairs).toBeUndefined();
  });

  // Bug khách báo: đề APTIS cho nhiều dòng chung một đáp án ("Both" ba lần), mà ở
  // dropdown mỗi dòng liệt kê cả cột phải ⇒ danh sách xổ xuống hiện "Both" ba lần.
  // Gộp ở server còn bịt lỗ lộ đáp án: đếm số lần lặp trong payload là ra phân bố.
  it("gộp đáp án trùng cho MATCHING dropdown trong đề thi của học sinh", async () => {
    mockedAssertLearner.mockImplementation(() => {});
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    mockedGetLimit.mockResolvedValue(3);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    } as never);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...examQuiz,
      questions: [
        {
          id: "qmatch",
          type: "MATCHING",
          prompt: "Topic: The Internet",
          points: 2,
          atSeconds: null,
          data: {
            pairs: [
              { left: "1. Too much information", right: "Both" },
              { left: "2. Requires skills", right: "Woman" },
              { left: "3. Changing the way we think", right: "Both" },
              { left: "4. Less patient", right: "Both" },
            ],
            extraRights: ["Man"],
            matchStyle: "dropdown",
          },
          options: [],
        },
      ],
    } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" } as never);

    const res = await POST(makeReq({}), params);
    const body = await res.json();
    expect(res.status).toBe(200);

    const d = body.data.questions[0].data as { rights: string[]; rightsMedia: unknown[] };
    expect([...d.rights].sort()).toEqual(["Both", "Man", "Woman"]);
    expect(d.rightsMedia).toHaveLength(3);
  });

  // Nối một-một: ba dòng cùng đáp "Both" cần đủ ba thẻ bên phải, gộp lại thì câu
  // hỏi không trả lời nổi ⇒ style connect KHÔNG được gộp.
  it("KHÔNG gộp đáp án trùng khi MATCHING ở style connect", async () => {
    mockedAssertLearner.mockImplementation(() => {});
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    mockedGetLimit.mockResolvedValue(3);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    } as never);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...examQuiz,
      questions: [
        {
          id: "qmatch",
          type: "MATCHING",
          prompt: "Match",
          points: 2,
          atSeconds: null,
          data: {
            pairs: [
              { left: "1", right: "Both" },
              { left: "2", right: "Both" },
            ],
            extraRights: ["Man"],
          },
          options: [],
        },
      ],
    } as never);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" } as never);

    const res = await POST(makeReq({}), params);
    const body = await res.json();
    const d = body.data.questions[0].data as { rights: string[]; matchStyle: string };
    expect([...d.rights].sort()).toEqual(["Both", "Both", "Man"]);
    expect(d.matchStyle).toBe("connect");
  });

  it("strips CHART/CLASSIFICATION to their public projection and yields null for a data-less GROUP", async () => {
    const interactiveQuiz = {
      ...examQuiz,
      questions: [
        {
          id: "qchart",
          type: "CHART",
          prompt: "chart",
          points: 1,
          atSeconds: null,
          data: {
            chart: {
              kind: "pie",
              tasks: { labels: true, values: true },
              series: [{ label: "A", values: [1] }],
            },
          },
          options: [],
        },
        {
          id: "qclass",
          type: "CLASSIFICATION",
          prompt: "classify",
          points: 1,
          atSeconds: null,
          data: {
            classification: {
              categories: [{ id: "c1", label: "Cat" }],
              cards: [{ id: "k1", text: "x" }],
              partialCredit: true,
            },
          },
          options: [],
        },
        // GROUP with no group payload → served data is null (false ternary branch).
        {
          id: "qgroup",
          type: "GROUP",
          prompt: "grp",
          points: 1,
          atSeconds: null,
          data: null,
          options: [],
        },
      ],
    };
    mockedAssertLearner.mockImplementation(() => {});
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(interactiveQuiz);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    mockedGetLimit.mockResolvedValue(3);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    });

    const res = await POST(makeReq({}), params);
    const body = await res.json();
    const qs = Object.fromEntries(body.data.questions.map((x: { id: string }) => [x.id, x]));

    expect(qs.qchart.data.chart.partCount).toBe(1);
    expect(qs.qclass.data.classification.categories).toHaveLength(1);
    expect(qs.qgroup.data).toBeNull();
  });
});

// ─── Full-simulation preview (D-227) ─────────────────────────────────────────
// A teacher/admin previewing their own course walks the exact student exam path
// so they truly experience it — draws the served set + arms the timer — but
// WITHOUT persisting: no QuizAttempt, no enrollment requirement, no attempt cap,
// and the teacher-role learner block (assertLearner) is skipped.
describe("POST /api/lessons/[id]/quiz/start — preview (D-227)", () => {
  it("draws the served set for an owner preview without creating an attempt or requiring enrollment", async () => {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...gate, isOwnerOrAdmin: true } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);

    const res = await POST(makeReq({}, "?preview=1"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    // Ephemeral attempt: nothing persisted, so there is no attempt id.
    expect(body.data.attemptId).toBeNull();
    expect(body.data.questions[0].id).toBe("que1");
    expect(body.data.timeLimitSeconds).toBe(600);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.findUnique).not.toHaveBeenCalled();
    // A teacher owner must NOT be blocked by the learner guard in preview.
    expect(mockedAssertLearner).not.toHaveBeenCalled();
  });

  it("ignores ?preview=1 for a non-owner (student) — the real attempt path still runs", async () => {
    mockedAssertLearner.mockImplementation(() => {});
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue({ ...gate, isOwnerOrAdmin: false } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    });

    const res = await POST(makeReq({}, "?preview=1"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.attemptId).toBe("a1");
    expect(prismaMock.quizAttempt.create).toHaveBeenCalledOnce();
  });
});

describe("POST /api/lessons/[id]/quiz/start — gate & sparse-data branches", () => {
  beforeEach(() => {
    mockedAssertLearner.mockImplementation(() => {});
    asUser({ id: "u-stu", role: "student" });
    mockedGetLimit.mockResolvedValue(3);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    });
  });

  it("404 when the lesson gate is missing", async () => {
    mockedGetLessonGate.mockResolvedValue(null);
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(404);
  });

  it("404 when the lesson cannot be viewed", async () => {
    mockedGetLessonGate.mockResolvedValue({ ...gate, canView: false } as never);
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(404);
  });

  it("403 when the module is locked for a non-owner", async () => {
    mockedGetLessonGate.mockResolvedValue({ ...gate, lock: { locked: true } } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(403);
  });

  it("defaults empty payloads for data-less FILL_BLANK / MATCHING / CLASSIFICATION / CHART and strips a GROUP", async () => {
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue({
      ...examQuiz,
      questions: [
        // No `data` → blanks default to [] (blankCount 0, mathBlanks []).
        {
          id: "qfill",
          type: "FILL_BLANK",
          prompt: "x",
          points: 1,
          atSeconds: null,
          data: null,
          options: [],
        },
        // No pairs → empty lefts/rights arrays.
        {
          id: "qmatch",
          type: "MATCHING",
          prompt: "m",
          points: 1,
          atSeconds: null,
          data: null,
          options: [],
        },
        // No chart / classification payload → data null.
        {
          id: "qchart",
          type: "CHART",
          prompt: "c",
          points: 1,
          atSeconds: null,
          data: null,
          options: [],
        },
        {
          id: "qclass",
          type: "CLASSIFICATION",
          prompt: "k",
          points: 1,
          atSeconds: null,
          data: null,
          options: [],
        },
        // GROUP WITH a payload → stripGroup runs (the non-null ternary arm).
        {
          id: "qgroup",
          type: "GROUP",
          prompt: "g",
          points: 1,
          atSeconds: null,
          data: { group: { intro: "read", children: [] } },
          options: [],
        },
        // A plain choice question exercises the served-options mapping path.
        {
          id: "qchoice",
          type: "SINGLE_CHOICE",
          prompt: "pick",
          points: 1,
          atSeconds: null,
          data: null,
          options: [{ id: "o1", text: "A", mediaUrl: null, mediaKind: null }],
        },
      ],
    });

    const res = await POST(makeReq({}), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    const qs = Object.fromEntries(body.data.questions.map((x: { id: string }) => [x.id, x]));
    expect(qs.qfill.data.blankCount).toBe(0);
    expect(qs.qfill.data.mathBlanks).toEqual([]);
    expect(qs.qmatch.data.lefts).toEqual([]);
    expect(qs.qchart.data).toBeNull();
    expect(qs.qclass.data).toBeNull();
    expect(qs.qgroup.data.group).toBeTruthy();
    expect(qs.qchoice.options).toHaveLength(1);
  });
});

// ─── Guest via share token or trial (D-233, D-444) ───────────────────────────
// An anonymous guest with a valid share token or trial lesson draws the exact student exam set
// but persists NOTHING — like preview: no QuizAttempt, no enrollment/cap check,
// and the learner guard is skipped (there is no user to block).
describe("POST /api/lessons/[id]/quiz/start — guest (D-233, D-444)", () => {
  it("trial guest without token draws questions without creating an attempt and returns signed guestTicket (D-444)", async () => {
    asUser(null);
    mockedGetLessonGate.mockResolvedValue(gate as never); // canView: true (trial lesson)
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);

    const res = await POST(makeReq({}, "", { "x-forwarded-for": "203.0.113.88" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.attemptId).toBeNull();
    expect(body.data.questions).toHaveLength(examQuiz.questions.length);
    expect(body.data.timeLimitSeconds).toBe(600);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.findUnique).not.toHaveBeenCalled();
    expect(mockedAssertLearner).not.toHaveBeenCalled();

    expect(body.data.guestTicket).toBeTruthy();
    const verified = verifyGuest<{
      lessonId: string;
      courseId?: string;
      startedAt: string;
      served: string[];
      token?: string;
    }>(body.data.guestTicket, "quiz");
    expect(verified).not.toBeNull();
    expect(verified?.lessonId).toBe("l1");
    expect(verified?.courseId).toBe(gate.courseId);
    expect(verified?.token).toBeUndefined();
    expect(verified?.served).toHaveLength(examQuiz.questions.length);

    expect(mockedEnforceRateLimit).toHaveBeenCalledWith(
      "guest-quiz-start:203.0.113.88",
      expect.objectContaining({ name: "quiz-start", limit: 60, windowSec: 60 }),
    );
  });

  it("guest with a valid share token draws questions without creating an attempt and returns signed guestTicket (D-443 #20/21)", async () => {
    asUser(null);
    mockedVerifyShareToken.mockResolvedValue(true);
    // canView is false — the token grants access instead of visibility.
    mockedGetLessonGate.mockResolvedValue({ ...gate, canView: false } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);

    const res = await POST(
      makeReq({}, "?share=tok", { "x-forwarded-for": "203.0.113.88" }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.attemptId).toBeNull();
    expect(body.data.questions).toHaveLength(examQuiz.questions.length);
    expect(body.data.timeLimitSeconds).toBe(600);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.findUnique).not.toHaveBeenCalled();
    expect(mockedAssertLearner).not.toHaveBeenCalled();

    // D-443 #20/#21: guestTicket signed payload
    expect(body.data.guestTicket).toBeTruthy();
    const verified = verifyGuest<{ lessonId: string; startedAt: string; served: string[] }>(
      body.data.guestTicket,
      "quiz",
    );
    expect(verified).not.toBeNull();
    expect(verified?.lessonId).toBe("l1");
    expect(verified?.served).toHaveLength(examQuiz.questions.length);

    // Rate limit
    expect(mockedEnforceRateLimit).toHaveBeenCalledWith(
      "guest-quiz-start:203.0.113.88",
      expect.objectContaining({ name: "quiz-start", limit: 60, windowSec: 60 }),
    );
  });

  it("allows a logged-in user with a valid share token to start quiz ephemerally without enrollment", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedVerifyShareToken.mockResolvedValue(true);
    mockedGetLessonGate.mockResolvedValue({ ...gate, canView: false } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);

    const res = await POST(makeReq({}, "?share=tok"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.attemptId).toBeNull();
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.findUnique).not.toHaveBeenCalled();
  });

  it("anonymous with no valid token is unauthorized", async () => {
    asUser(null);
    mockedVerifyShareToken.mockResolvedValue(false);
    mockedGetLessonGate.mockResolvedValue({ ...gate, canView: false } as never);

    const res = await POST(makeReq({}, ""), params);
    expect(res.status).toBe(401);
  });

  it("a guest is blocked by a locked module (403)", async () => {
    asUser(null);
    mockedVerifyShareToken.mockResolvedValue(true);
    mockedGetLessonGate.mockResolvedValue({
      ...gate,
      canView: false,
      lock: { locked: true },
    } as never);

    const res = await POST(makeReq({}, "?share=tok"), params);
    expect(res.status).toBe(403);
  });

  it("an authenticated learner never triggers the token check", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({ id: "a1", startedAt: new Date() });

    const res = await POST(makeReq({}, "?share=tok"), params);
    expect(res.status).toBe(200);
    expect(mockedVerifyShareToken).not.toHaveBeenCalled();
  });
});

// D-251 + D-213: the exam draw is a SECOND serve path (the non-exam one lives in
// ../route.ts) and it must gate the transcript identically. A freshly started
// attempt holds no result, so `after_submit` reveals nothing here — the text
// arrives with the graded results instead.
describe("POST /api/lessons/[id]/quiz/start — audio transcript (D-251)", () => {
  const TEXT = "Woman: Good morning.";

  const audioExamQuiz = (data: unknown) => ({
    ...examQuiz,
    questions: [
      {
        id: "que1",
        type: "SINGLE_CHOICE",
        prompt: "What did you hear?",
        points: 1,
        atSeconds: null,
        data,
        mediaUrl: "https://cdn.example/listening.mp3",
        mediaKind: "AUDIO",
        options: [{ id: "o1", text: "A" }],
      },
    ],
  });

  async function startWith(data: unknown) {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(audioExamQuiz(data));
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    mockedGetLimit.mockResolvedValue(3);
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    });
    return (await (await POST(makeReq({}), params)).json()) as {
      data: { questions: { audioTranscript?: string | null }[] };
    };
  }

  it("serves an always transcript in an exam draw", async () => {
    const body = await startWith({ audioTranscript: TEXT, audioTranscriptReveal: "always" });

    expect(body.data.questions[0].audioTranscript).toBe(TEXT);
  });

  it("withholds an after_submit transcript from a freshly started attempt", async () => {
    const body = await startWith({ audioTranscript: TEXT });

    expect(body.data.questions[0].audioTranscript).toBeNull();
    expect(JSON.stringify(body)).not.toContain("Good morning");
  });

  it("falls back to the asset transcript in an exam draw", async () => {
    mockedLoadAssetTranscripts.mockResolvedValue(
      new Map([["https://cdn.example/listening.mp3", "From the file"]]),
    );

    const body = await startWith({ audioTranscriptReveal: "always" });

    expect(body.data.questions[0].audioTranscript).toBe("From the file");
  });
});

// ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────────
// Lượt mô phỏng vẫn KHÔNG tạo attempt (như D-227), nhưng khác preview lỏng ở hai
// điểm: khoá module có hiệu lực, và ngân sách nghe audio ĐƯỢC cấp để giáo viên
// cảm nhận được giới hạn (số lượt đã dùng thì client tự đếm trong phiên).
describe("POST /api/lessons/[id]/quiz/start — simulate (D-349)", () => {
  const SIM = "?preview=1&simulate=1";

  const audioQuiz = {
    ...examQuiz,
    questions: [
      {
        id: "que1",
        type: "SINGLE_CHOICE",
        prompt: "What did you hear?",
        points: 1,
        atSeconds: null,
        data: { audioMaxPlays: 2 },
        mediaUrl: "https://cdn.example/listening.mp3",
        mediaKind: "AUDIO",
        options: [{ id: "o1", text: "A" }],
      },
    ],
  };

  function armOwner(quiz: unknown = examQuiz, over: Record<string, unknown> = {}) {
    asUser({ id: "u-teacher", role: "teacher" });
    mockedGetLessonGate.mockResolvedValue({ ...gate, isOwnerOrAdmin: true, ...over } as never);
    prismaMock.quiz.findUnique.mockResolvedValue(quiz);
  }

  it("không tạo QuizAttempt nào cho chủ khóa đang mô phỏng", async () => {
    armOwner();

    const res = await POST(makeReq({}, SIM), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.attemptId).toBeNull();
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
  });

  it("truyền cờ simulate xuống getLessonGate", async () => {
    armOwner();
    await POST(makeReq({}, SIM), params);
    expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", expect.anything(), { simulate: true });
  });

  it("từ chối bắt đầu khi module đang khoá lúc mô phỏng", async () => {
    armOwner(examQuiz, { lock: { locked: true, reasons: ["password"] } });

    const res = await POST(makeReq({}, SIM), params);
    expect(res.status).toBe(403);
    expect(prismaMock.quizAttempt.create).not.toHaveBeenCalled();
  });

  it("CẤP ngân sách audio khi mô phỏng, với audioPlaysUsed = 0 và không truy vấn QuizAudioPlay", async () => {
    armOwner(audioQuiz);

    const res = await POST(makeReq({}, SIM), params);
    const body = await res.json();

    expect(body.data.questions[0].audioMaxPlays).toBe(2);
    expect(body.data.questions[0].audioPlaysUsed).toBe(0);
    expect(prismaMock.quizAudioPlay.findMany).not.toHaveBeenCalled();
  });

  it("preview LỎNG vẫn KHÔNG có ngân sách audio (D-250 không hồi quy)", async () => {
    armOwner(audioQuiz);

    const res = await POST(makeReq({}, "?preview=1"), params);
    const body = await res.json();

    expect(body.data.questions[0].audioMaxPlays).toBeUndefined();
  });

  it("học sinh không đổi hành vi khi thêm cờ: vẫn tạo attempt thật", async () => {
    asUser({ id: "u-stu", role: "student" });
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(examQuiz);
    prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
    prismaMock.quizAttempt.count.mockResolvedValue(0);
    prismaMock.quizAttempt.create.mockResolvedValue({
      id: "a1",
      startedAt: new Date("2026-01-01"),
    });

    const res = await POST(makeReq({}, SIM), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.attemptId).toBe("a1");
    expect(prismaMock.quizAttempt.create).toHaveBeenCalled();
  });
});
