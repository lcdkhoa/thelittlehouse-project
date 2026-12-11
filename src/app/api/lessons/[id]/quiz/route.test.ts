import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  const getAuthContext = vi.fn();
  const requireAuth = vi.fn(async (req) => {
    const ctx = await getAuthContext(req);
    if (!ctx?.user) throw new AuthError(401, "Authentication required");
    return ctx.user;
  });
  return {
    AuthError,
    getAuthContext,
    requireAuth,
    requirePermission: vi.fn(),
  };
});

vi.mock("@/lib/course-access", () => ({
  getLessonContext: vi.fn(),
  getLessonGate: vi.fn(),
}));

vi.mock("@/lib/entitlements", () => ({ requireFeature: vi.fn(), requireFeatureForTier: vi.fn() }));

// The file-level transcript lookup is server-only + hits Prisma; mock it so each
// test states plainly what the audio ASSET carries (D-251).
vi.mock("@/lib/audio-transcript-server", () => ({ loadAssetTranscripts: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { DELETE, GET, PUT } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { requireFeature, requireFeatureForTier } from "@/lib/entitlements";
import { loadAssetTranscripts } from "@/lib/audio-transcript-server";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedRequireFeature = vi.mocked(requireFeature);
const mockedRequireFeatureForTier = vi.mocked(requireFeatureForTier);
const mockedLoadAssetTranscripts = vi.mocked(loadAssetTranscripts);

function makeReq(
  body?: unknown,
  url = "http://localhost/api/lessons/l1/quiz",
  headers: Record<string, string> = {},
): NextRequest {
  return {
    headers: new Headers(headers),
    method: "PUT",
    url,
    nextUrl: new URL(url),
    json: async () => body,
  } as unknown as NextRequest;
}
const SIM_URL = "http://localhost/api/lessons/l1/quiz?simulate=1";
const SHARE_URL = "http://localhost/api/lessons/l1/quiz?share=tok";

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

// Khách VÔ DANH đi bằng link chia sẻ trên khoá PRIVATE/DRAFT: `getLessonGate`
// không biết share token nên nó luôn trả `canView: false` cho họ. Đây là trạng
// thái THẬT (đo trên production 2026-08-20: 404), khác hẳn `learnerGate` — cái
// đó là khách vô danh trên khoá PUBLIC, nơi `canViewContent` vốn trả true.
const sharedGate = {
  courseId: "c1",
  ownerId: "u-teacher",
  canView: false,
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
  mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
  // Default: no prior attempts (the review-card query, D-220). Individual tests
  // override this to exercise best-score / reviewable-last-attempt behaviour.
  prismaMock.quizAttempt.findMany.mockResolvedValue([]);
  // Default: this learner has spent no audio plays (D-250). The lazily-built mock
  // returns `undefined` for an unstubbed call, which would break the .map below it.
  prismaMock.quizAudioPlay.findMany.mockResolvedValue([]);
  // Default: the audio FILE carries no transcript, so only per-question overrides
  // show up unless a test says otherwise (D-251).
  mockedLoadAssetTranscripts.mockResolvedValue(new Map());
  // Index tham chiếu media (pha C): PUT/DELETE giờ đi qua `syncBodyMediaRefs`.
  // `prismaMock` là proxy lười — model chưa mock trả `undefined`, KHÔNG trả `[]`
  // — nên thiếu default này thì mọi test PUT sẵn có nổ ở `.map`, không phải vì
  // hồi quy thật.
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
  prismaMock.question.findMany.mockResolvedValue([]);
  prismaMock.question.create.mockResolvedValue({ id: "que-default", options: [] } as never);
});

describe("GET /api/lessons/[id]/quiz", () => {
  it("không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(sharedGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);

    const res = await GET(makeReq(undefined, SHARE_URL), params);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.data).toBeUndefined();
  });

  it("có phiên, chưa ghi danh PRIVATE, ?share= hợp lệ ⇒ 404", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-stu", role: "student" },
    } as never);
    mockedGetLessonGate.mockResolvedValue(sharedGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);

    const res = await GET(makeReq(undefined, SHARE_URL), params);
    expect(res.status).toBe(404);
  });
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

  it("GET trả askRetakeReflection cho cả teacher lẫn student", async () => {
    // Teacher:
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-teacher", role: "teacher" } } as never);
    mockedGetLessonGate.mockResolvedValue(ownerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue({ ...sampleQuiz, askRetakeReflection: true });
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

    const resTeacher = await GET(makeReq(), params);
    const bodyTeacher = await resTeacher.json();
    expect(resTeacher.status).toBe(200);
    expect(bodyTeacher.data.askRetakeReflection).toBe(true);

    // Student:
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);

    const resStudent = await GET(makeReq(), params);
    const bodyStudent = await resStudent.json();
    expect(resStudent.status).toBe(200);
    expect(bodyStudent.data.askRetakeReflection).toBe(true);
  });

  // ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────
  // Bẫy đắt nhất của cả epic: route này short-circuit cho nhân sự và trả NGUYÊN
  // đáp án. Không chặn ở nhánh mô phỏng thì "màn hình học sinh" hiện luôn đáp án
  // — đúng kiểu tách đường teacher/student đã đẻ ra D-213.
  describe("simulate (D-349)", () => {
    it("CHỦ KHÓA mô phỏng nhận payload ĐÃ STRIP: không isCorrect, không explanation", async () => {
      mockedGetAuthContext.mockResolvedValue({
        user: { id: "u-teacher", role: "teacher" },
      } as never);
      mockedGetLessonGate.mockResolvedValue(ownerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      const res = await GET(makeReq(undefined, SIM_URL), params);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.questions[0].options[0]).not.toHaveProperty("isCorrect");
      expect(body.data.questions[0].explanation).toBeNull();
    });

    it("truyền cờ simulate xuống getLessonGate để khoá module có hiệu lực", async () => {
      mockedGetAuthContext.mockResolvedValue({
        user: { id: "u-teacher", role: "teacher" },
      } as never);
      mockedGetLessonGate.mockResolvedValue(ownerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      await GET(makeReq(undefined, SIM_URL), params);
      expect(mockedGetLessonGate).toHaveBeenCalledWith("l1", expect.anything(), {
        simulate: true,
      });
    });

    it("từ chối quiz của module ĐANG KHOÁ với chủ khóa đang mô phỏng", async () => {
      mockedGetAuthContext.mockResolvedValue({
        user: { id: "u-teacher", role: "teacher" },
      } as never);
      mockedGetLessonGate.mockResolvedValue({
        ...ownerGate,
        lock: { locked: true, reasons: ["password"] },
      } as never);

      const res = await GET(makeReq(undefined, SIM_URL), params);
      expect(res.status).toBe(403);
    });

    it("KHÔNG mô phỏng thì chủ khóa vẫn nhận đủ đáp án (D-227 không hồi quy)", async () => {
      mockedGetAuthContext.mockResolvedValue({
        user: { id: "u-teacher", role: "teacher" },
      } as never);
      mockedGetLessonGate.mockResolvedValue(ownerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      const res = await GET(makeReq(), params);
      const body = await res.json();
      expect(body.data.questions[0].options[0].isCorrect).toBe(true);
    });

    it("TRỢ GIẢNG mô phỏng cũng bị strip", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: { id: "co-1", role: "teacher" } } as never);
      mockedGetLessonGate.mockResolvedValue(ownerGate as never); // trợ giảng ACCEPTED ⇒ isOwnerOrAdmin
      prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      const res = await GET(makeReq(undefined, SIM_URL), params);
      const body = await res.json();
      expect(body.data.questions[0].options[0]).not.toHaveProperty("isCorrect");
    });

    it("ADMIN mô phỏng cũng bị strip", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
      mockedGetLessonGate.mockResolvedValue(ownerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      const res = await GET(makeReq(undefined, SIM_URL), params);
      const body = await res.json();
      expect(body.data.questions[0].options[0]).not.toHaveProperty("isCorrect");
    });

    it("HỌC SINH không đổi gì khi có/không có cờ", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
      mockedGetLessonGate.mockResolvedValue(learnerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      const plain = await (await GET(makeReq(), params)).json();
      const simulated = await (await GET(makeReq(undefined, SIM_URL), params)).json();
      expect(simulated.data.questions[0].options[0]).toEqual(plain.data.questions[0].options[0]);
      expect(simulated.data.questions[0].explanation).toEqual(plain.data.questions[0].explanation);
    });
  });

  // D-250 + D-213: the budget is a per-ROLE decision, so cover each branch. A guest
  // has no row to count against, and an owner is previewing — serving either of them
  // a budget would make their player call an endpoint that must reject them.
  describe("audio play budget (D-250)", () => {
    const audioQuiz = {
      id: "q1",
      lessonId: "l1",
      passingScore: 70,
      required: true,
      questions: [
        {
          id: "qa",
          type: "SINGLE_CHOICE",
          prompt: "What did you hear?",
          explanation: "e",
          points: 1,
          data: { audioMaxPlays: 2 },
          mediaUrl: "https://cdn.example/listening.mp3",
          mediaKind: "AUDIO",
          options: [{ id: "o1", text: "A", isCorrect: true, sortOrder: 0 }],
        },
      ],
    };

    it("serves maxPlays + how many the learner already spent", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
      mockedGetLessonGate.mockResolvedValue(learnerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue(audioQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);
      prismaMock.quizAudioPlay.findMany.mockResolvedValue([{ questionId: "qa", plays: 1 }]);

      const res = await GET(makeReq(), params);
      const body = await res.json();

      expect(body.data.questions[0].audioMaxPlays).toBe(2);
      expect(body.data.questions[0].audioPlaysUsed).toBe(1);
    });

    it("a question with no configured limit serves maxPlays 0 (unlimited, plain player)", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
      mockedGetLessonGate.mockResolvedValue(learnerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue({
        ...audioQuiz,
        questions: [{ ...audioQuiz.questions[0], data: null }],
      });
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      const res = await GET(makeReq(), params);
      const body = await res.json();
      expect(body.data.questions[0].audioMaxPlays).toBe(0);
    });

    it("the owner's preview gets no budget (the full record has no top-level budget fields)", async () => {
      mockedGetAuthContext.mockResolvedValue({
        user: { id: "u-teacher", role: "teacher" },
      } as never);
      mockedGetLessonGate.mockResolvedValue(ownerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue(audioQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      const res = await GET(makeReq(), params);
      const body = await res.json();

      expect(body.data.questions[0].audioMaxPlays).toBeUndefined();
    });
  });

  it("returns null when no quiz exists", async () => {
    mockedGetLessonGate.mockResolvedValue(ownerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: null });
  });

  it("404 when the lesson gate is missing", async () => {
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

  // D-254 + D-253: ORDERING shuffle and FILL_BLANK dropdown options are separate
  // serve paths from the generic per-type strip — prove them explicitly here.
  describe("ORDERING serve (D-254)", () => {
    const orderingQuiz = {
      id: "q1",
      lessonId: "l1",
      passingScore: 70,
      required: true,
      questions: [
        {
          id: "ord",
          type: "ORDERING",
          prompt: "Order these",
          explanation: "e",
          points: 3,
          options: [],
          data: {
            ordering: {
              items: ["first", "second", "third"],
              partialCredit: true,
            },
          },
        },
      ],
    };

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("shuffles items for a learner without leaking the authored order", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
      mockedGetLessonGate.mockResolvedValue(learnerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue(orderingQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      const res = await GET(makeReq(), params);
      const body = await res.json();
      const ord = body.data.questions[0];

      expect(ord.data.ordering.partialCredit).toBe(true);
      expect([...ord.data.ordering.items].sort()).toEqual(["first", "second", "third"]);
      // Fisher–Yates with random=0 → a known non-identity permutation for n≥3.
      expect(ord.data.ordering.items).toEqual(["second", "third", "first"]);
      expect(ord.explanation).toBeNull();
    });

    it("keeps authored order for the owner preview (early return before strip)", async () => {
      mockedGetAuthContext.mockResolvedValue({
        user: { id: "u-teacher", role: "teacher" },
      } as never);
      mockedGetLessonGate.mockResolvedValue(ownerGate as never);
      prismaMock.quiz.findUnique.mockResolvedValue(orderingQuiz);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

      const res = await GET(makeReq(), params);
      const body = await res.json();

      expect(body.data.questions[0].data.ordering.items).toEqual(["first", "second", "third"]);
      expect(body.data.questions[0].data.ordering.partialCredit).toBe(true);
    });
  });

  describe("FILL_BLANK dropdown serve (D-253)", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("serves blankOptions with accept[0] plus distractors, not distractors alone", async () => {
      vi.spyOn(Math, "random").mockReturnValue(0);
      mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
      mockedGetLessonGate.mockResolvedValue(learnerGate as never);
      prismaMock.lessonProgress.findUnique.mockResolvedValue(null);
      prismaMock.quiz.findUnique.mockResolvedValue({
        id: "q1",
        lessonId: "l1",
        passingScore: 70,
        required: true,
        questions: [
          {
            id: "fb",
            type: "FILL_BLANK",
            prompt: "Pick <1> or type <2>",
            explanation: "e",
            points: 2,
            options: [],
            data: {
              blanks: [
                { accept: ["correct"], distractors: ["wrong1", "wrong2"] },
                { accept: ["typed-only"] },
              ],
            },
          },
        ],
      });

      const res = await GET(makeReq(), params);
      const body = await res.json();
      const fb = body.data.questions[0];

      expect(fb.data.blankCount).toBe(2);
      // Dropdown blank: primary accept merged with distractors (same multiset).
      expect([...fb.data.blankOptions[0]].sort()).toEqual(["correct", "wrong1", "wrong2"]);
      expect(fb.data.blankOptions[0]).toContain("correct");
      expect(fb.data.blankOptions[0]).not.toEqual(["wrong1", "wrong2"]);
      // Shuffled server-side so the correct answer is not stuck at index 0.
      expect(fb.data.blankOptions[0]).toEqual(["wrong1", "wrong2", "correct"]);
      // Typed blank with no distractors → null (free text).
      expect(fb.data.blankOptions[1]).toBeNull();
      expect(fb.data.mathBlanks).toEqual([false, false]);
    });
  });

  it("strips each question type correctly for a learner (per-type answer-key removal)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);
    prismaMock.quiz.findUnique.mockResolvedValue({
      id: "q1",
      lessonId: "l1",
      passingScore: 70,
      required: true,
      questions: [
        {
          id: "fb",
          type: "FILL_BLANK",
          prompt: "<1> and <2>",
          explanation: "e",
          points: 2,
          options: [],
          // one plain blank, one math blank → mathBlanks = [false, true]
          data: { blanks: [{ accept: ["4"] }, { accept: ["$x^2$"] }] },
        },
        {
          id: "mt",
          type: "MATCHING",
          prompt: "match",
          explanation: "e",
          points: 2,
          options: [],
          data: {
            pairs: [
              { left: "a", right: "1", leftMedia: { url: "u", kind: "IMAGE" }, rightMedia: null },
              { left: "b", right: "2" },
            ],
            // D-249: a distractor answer belonging to no pair + dropdown style.
            extraRights: ["3"],
            matchStyle: "dropdown",
          },
        },
        {
          id: "ch",
          type: "CHART",
          prompt: "chart",
          explanation: "e",
          points: 1,
          options: [],
          data: {
            chart: {
              kind: "pie",
              tasks: { labels: true, values: true },
              series: [{ label: "A", values: [1] }],
            },
          },
        },
        {
          id: "cl",
          type: "CLASSIFICATION",
          prompt: "classify",
          explanation: "e",
          points: 1,
          options: [],
          data: {
            classification: {
              categories: [{ id: "c1", label: "Cat" }],
              cards: [{ id: "k1", text: "x" }],
              partialCredit: false,
            },
          },
        },
        // GROUP with no group data → the stripper returns data:null (false branch).
        {
          id: "gr",
          type: "GROUP",
          prompt: "grp",
          explanation: "e",
          points: 1,
          options: [],
          data: null,
        },
      ],
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    const q = Object.fromEntries(body.data.questions.map((x: { id: string }) => [x.id, x]));

    // FILL_BLANK: count + which blanks want a formula, never the answers themselves.
    expect(q.fb.data).toEqual({
      blankCount: 2,
      mathBlanks: [false, true],
      blankOptions: [null, null],
    });
    expect(q.fb.explanation).toBeNull();

    // MATCHING: lefts keep order + media; rights are shuffled but same multiset.
    expect(q.mt.data.lefts).toEqual(["a", "b"]);
    expect(q.mt.data.leftsMedia[0]).toEqual({ url: "u", kind: "IMAGE" });
    expect(q.mt.data.leftsMedia[1]).toBeNull();
    // D-249: the distractor is served alongside the pairs' answers (more answers
    // than rows), media stays aligned (null for a distractor), and the style rides along.
    expect([...q.mt.data.rights].sort()).toEqual(["1", "2", "3"]);
    expect(q.mt.data.rightsMedia).toHaveLength(3);
    expect(q.mt.data.rightsMedia[q.mt.data.rights.indexOf("3")]).toBeNull();
    expect(q.mt.data.matchStyle).toBe("dropdown");
    // The answer key itself never ships: no `pairs` on the learner payload.
    expect(q.mt.data.pairs).toBeUndefined();

    // CHART: public projection only (no answer values leaked as the key).
    expect(q.ch.data.chart.partCount).toBe(1);

    // CLASSIFICATION: categories + cards, no correct placement.
    expect(q.cl.data.classification.categories).toHaveLength(1);

    // GROUP with absent data → null.
    expect(q.gr.data).toBeNull();
  });

  // Bug khách báo: đề APTIS cho nhiều dòng chung một đáp án ("Both" ba lần), mà ở
  // dropdown mỗi dòng liệt kê cả cột phải ⇒ danh sách xổ xuống hiện "Both" ba lần.
  it("gộp đáp án trùng của MATCHING dropdown, giữ nguyên khi ở style connect", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);
    const aptisPairs = [
      { left: "1. Too much information", right: "Both" },
      { left: "2. Requires skills", right: "Woman" },
      { left: "3. Changing the way we think", right: "Both" },
      { left: "4. Less patient", right: "Both" },
    ];
    prismaMock.quiz.findUnique.mockResolvedValue({
      id: "q1",
      lessonId: "l1",
      passingScore: 70,
      required: true,
      questions: [
        {
          id: "drop",
          type: "MATCHING",
          prompt: "Topic: The Internet",
          explanation: "e",
          points: 2,
          options: [],
          data: { pairs: aptisPairs, extraRights: ["Man"], matchStyle: "dropdown" },
        },
        {
          id: "conn",
          type: "MATCHING",
          prompt: "Match",
          explanation: "e",
          points: 2,
          options: [],
          data: { pairs: aptisPairs, extraRights: ["Man"] },
        },
      ],
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();
    const q = Object.fromEntries(body.data.questions.map((x: { id: string }) => [x.id, x]));

    // Dropdown: mỗi đáp án đúng một mục — và payload không còn để lộ phân bố đáp án.
    expect([...q.drop.data.rights].sort()).toEqual(["Both", "Man", "Woman"]);
    expect(q.drop.data.rightsMedia).toHaveLength(3);
    // Connect: nối một-một nên phải đủ một thẻ cho mỗi cặp.
    expect([...q.conn.data.rights].sort()).toEqual(["Both", "Both", "Both", "Man", "Woman"]);
  });

  it("defaults FILL_BLANK/MATCHING data to empty when the stored payload has no blanks/pairs", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);
    prismaMock.quiz.findUnique.mockResolvedValue({
      id: "q1",
      lessonId: "l1",
      passingScore: 70,
      required: true,
      questions: [
        // No `data` at all → `d.blanks ?? []` / `d.pairs ?? []` defaults kick in.
        {
          id: "fb2",
          type: "FILL_BLANK",
          prompt: "<1>",
          explanation: "e",
          points: 1,
          options: [],
          data: null,
        },
        {
          id: "mt2",
          type: "MATCHING",
          prompt: "match",
          explanation: "e",
          points: 1,
          options: [],
          data: null,
        },
        // CHART/CLASSIFICATION with no answer-key payload → strip to null.
        {
          id: "ch2",
          type: "CHART",
          prompt: "chart",
          explanation: "e",
          points: 1,
          options: [],
          data: null,
        },
        {
          id: "cl2",
          type: "CLASSIFICATION",
          prompt: "classify",
          explanation: "e",
          points: 1,
          options: [],
          data: null,
        },
      ],
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    const q = Object.fromEntries(body.data.questions.map((x: { id: string }) => [x.id, x]));

    expect(q.fb2.data).toEqual({ blankCount: 0, mathBlanks: [], blankOptions: [] });
    // matchStyle is always served (D-249); absent in `data` ⇒ the legacy "connect".
    expect(q.mt2.data).toEqual({
      lefts: [],
      leftsMedia: [],
      rights: [],
      rightsMedia: [],
      matchStyle: "connect",
    });
    expect(q.ch2.data).toBeNull();
    expect(q.cl2.data).toBeNull();
  });

  it("404 when the gate exists but the viewer cannot view (canView: false)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue({ ...learnerGate, canView: false } as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("500s when the DB read fails", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockRejectedValue(new Error("db down"));

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
  });

  it("strips a GROUP that HAS data down to its public shape for a learner", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);
    prismaMock.quiz.findUnique.mockResolvedValue({
      id: "q1",
      lessonId: "l1",
      passingScore: 70,
      required: true,
      questions: [
        {
          id: "gr",
          type: "GROUP",
          prompt: "grp",
          explanation: "e",
          points: 2,
          options: [],
          data: {
            group: {
              stimulus: "<p>Passage</p>",
              children: [
                {
                  id: "child1",
                  type: "SINGLE_CHOICE",
                  prompt: "pick",
                  points: 2,
                  data: null,
                  options: [
                    { id: "x1", text: "A", isCorrect: true },
                    { id: "x2", text: "B", isCorrect: false },
                  ],
                },
              ],
            },
          },
        },
      ],
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    const gr = body.data.questions[0];
    // The public group shape is present (stripGroup ran) but no answer key leaks.
    expect(gr.data.group).toBeTruthy();
    expect(JSON.stringify(gr.data)).not.toContain("isCorrect");
    expect(gr.explanation).toBeNull();
  });

  // ── Completed-quiz review payload (D-220) ──
  it("returns best score, attempt count and a re-graded reviewable last attempt once completed", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "COMPLETED",
      score: 100,
      completedAt: new Date(),
    } as never);
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      { id: "a2", score: 100, passed: true, createdAt: new Date(), answers: { que1: ["o1"] } },
      { id: "a1", score: 50, passed: false, createdAt: new Date(), answers: { que1: ["o2"] } },
    ] as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.attemptsCount).toBe(2);
    expect(body.data.bestScore).toBe(100);
    // The most-recent attempt is re-graded against the live questions, revealing
    // the answer key the review overlay needs.
    expect(body.data.lastAttempt.id).toBe("a2");
    expect(body.data.lastAttempt.answers).toEqual({ que1: ["o1"] });
    expect(body.data.lastAttempt.results[0].correct).toBe(true);
    expect(body.data.lastAttempt.results[0].correctOptionIds).toEqual(["o1"]);
  });

  it("exposes the most-recent attempt's durationSeconds as lastDurationSeconds (D-225)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "COMPLETED",
      score: 100,
      completedAt: new Date(),
    } as never);
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        id: "a2",
        score: 100,
        passed: true,
        createdAt: new Date(),
        answers: { que1: ["o1"] },
        durationSeconds: 192,
      },
      {
        id: "a1",
        score: 50,
        passed: false,
        createdAt: new Date(),
        answers: { que1: ["o2"] },
        durationSeconds: 40,
      },
    ] as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    // The LAST attempt's time-taken (createdAt desc → a2), not the best-scoring one.
    expect(body.data.lastDurationSeconds).toBe(192);
  });

  it("lastDurationSeconds is null when the learner has no attempts (D-225)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);
    // findMany defaults to [] (beforeEach) → no attempts.

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(body.data.lastDurationSeconds).toBeNull();
  });

  it("never reveals the answer key before the lesson is completed", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
    // Attempted but NOT passed → an open retake must not read the key.
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "IN_PROGRESS",
      score: 50,
      completedAt: null,
    } as never);
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      { id: "a1", score: 50, passed: false, createdAt: new Date(), answers: { que1: ["o2"] } },
    ] as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    // Stats are safe to expose; the reviewable last attempt is withheld.
    expect(body.data.attemptsCount).toBe(1);
    expect(body.data.bestScore).toBe(50);
    expect(body.data.lastAttempt).toBeNull();
  });

  it("does not build a review payload for an exam quiz", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue({ ...sampleQuiz, timeLimitSeconds: 600 } as never);
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "COMPLETED",
      score: 100,
      completedAt: new Date(),
    } as never);
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      { id: "a1", score: 100, passed: true, createdAt: new Date(), answers: { que1: ["o1"] } },
    ] as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.attemptsCount).toBe(1);
    // A pooled/shuffled/timed quiz reviews against its served snapshot — deferred.
    expect(body.data.lastAttempt).toBeNull();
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
    expect(body).toEqual({
      success: true,
      data: { ok: true, questions: [{ id: "que1", optionIds: [] }] },
    });
    expect(prismaMock.quiz.upsert).toHaveBeenCalledOnce();
    // No media/chart/random → no feature gate.
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("PUT lưu askRetakeReflection true", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const res = await PUT(makeReq({ ...validBody, askRetakeReflection: true }), params);

    expect(res.status).toBe(200);
    const upsertCall = prismaMock.quiz.upsert.mock.calls[0][0];
    expect(upsertCall.update.askRetakeReflection).toBe(true);
    expect(upsertCall.create.askRetakeReflection).toBe(true);
  });

  it("PUT không gửi askRetakeReflection thì không ghi đè cờ (giữ nguyên giá trị cũ)", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const res = await PUT(makeReq(validBody), params);

    expect(res.status).toBe(200);
    const upsertCall = prismaMock.quiz.upsert.mock.calls[0][0];
    expect(upsertCall.update).not.toHaveProperty("askRetakeReflection");
    expect(upsertCall.create).not.toHaveProperty("askRetakeReflection");
  });

  // Course-scoped capabilities resolve on the course OWNER's tier (D-152) — the
  // owner pays for what their course can contain. requirePermission lets an
  // ACCEPTED co-teacher through (no requireOwner), so gating on the actor means a
  // free-tier co-teacher cannot save ANY edit to a quiz whose media the Ultra
  // owner already paid for — and, in reverse, an Ultra co-teacher could add
  // Ultra-only content to a Premium owner's course.
  it("gates quiz media on the course OWNER's tier, not the editing co-teacher's", async () => {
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
    expect(mockedRequireFeatureForTier).toHaveBeenCalledWith("ultra", "quiz_media", {
      isAdmin: false,
    });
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

  it("gates randomized draws (pool/shuffle) on the owner tier and stores the exam fields", async () => {
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const res = await PUT(
      makeReq({
        ...validBody,
        poolSize: 5,
        shuffleQuestions: true,
        shuffleOptions: true,
        timeLimitSeconds: 60,
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledWith("premium", "quiz_random_pool", {
      isAdmin: false,
    });
    // Positive exam fields flow into the upsert (the ">0" true branches).
    const upsert = prismaMock.quiz.upsert.mock.calls[0][0];
    expect(upsert.create.poolSize).toBe(5);
    expect(upsert.create.timeLimitSeconds).toBe(60);
    expect(upsert.create.shuffleQuestions).toBe(true);
    // required:true also forces completionEnforced on the lesson.
    expect(prismaMock.lesson.update).toHaveBeenCalledWith({
      where: { id: "l1" },
      data: { completionEnforced: true },
    });
  });

  it("does not touch the lesson flag or the random gate for a non-required, plain quiz", async () => {
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const res = await PUT(
      makeReq({ ...validBody, required: false, poolSize: null, timeLimitSeconds: 0 }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
    // null/0 exam fields normalize to null (the ">0" false branches).
    const upsert = prismaMock.quiz.upsert.mock.calls[0][0];
    expect(upsert.create.poolSize).toBeNull();
    expect(upsert.create.timeLimitSeconds).toBeNull();
  });

  it("gates CHART questions on the course OWNER's tier (interactive_chart)", async () => {
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "ultra" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const chartBody = {
      ...validBody,
      questions: [
        {
          prompt: "chart q",
          type: "CHART",
          points: 1,
          options: [],
          data: {
            chart: {
              kind: "PIE",
              tasks: { values: true, labels: true },
              series: [
                { label: "A", values: [50] },
                { label: "B", values: [50] },
              ],
            },
          },
        },
      ],
    };

    const res = await PUT(makeReq(chartBody), params);

    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledWith("ultra", "interactive_chart", {
      isAdmin: false,
    });
  });

  it("gates CLASSIFICATION questions on the course OWNER's tier (interactive_classification)", async () => {
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const classificationBody = {
      ...validBody,
      questions: [
        {
          prompt: "classify q",
          type: "CLASSIFICATION",
          points: 1,
          options: [],
          data: {
            classification: {
              categories: [
                { id: "c1", label: "Cat 1" },
                { id: "c2", label: "Cat 2" },
              ],
              cards: [{ id: "k1", text: "card", categoryId: "c1" }],
            },
          },
        },
      ],
    };

    const res = await PUT(makeReq(classificationBody), params);

    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledWith(
      "premium",
      "interactive_classification",
      { isAdmin: false },
    );
  });

  it("gates GROUP questions on the course OWNER's tier (question_groups) and stores the computed points total", async () => {
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const groupBody = {
      ...validBody,
      questions: [
        {
          prompt: "group q",
          type: "GROUP",
          points: 999, // meaningless for GROUP — the stored value must be the computed sum instead.
          options: [],
          data: {
            group: {
              children: [
                {
                  id: "child1",
                  type: "SINGLE_CHOICE",
                  prompt: "pick one",
                  points: 3,
                  options: [
                    { text: "A", isCorrect: true },
                    { text: "B", isCorrect: false },
                  ],
                },
              ],
            },
          },
        },
      ],
    };

    const res = await PUT(makeReq(groupBody), params);

    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledWith("premium", "question_groups", {
      isAdmin: false,
    });
    const created = prismaMock.question.create.mock.calls[0][0];
    // groupPoints() sum of children (3), not the meaningless top-level `points: 999`.
    expect(created.data.points).toBe(3);
    expect(created.data.data).not.toBe(null);
  });

  it("on a free-tier owner: admin bypasses all 5 quiz gates (200 + write); owner and co-teacher get 403 FEATURE_LOCKED", async () => {
    const { FeatureError } = await import("@/lib/entitlements-core");
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequireFeatureForTier.mockImplementation(async (tier, feature, opts) => {
      if (tier === "free" && !opts?.isAdmin) throw new FeatureError(feature, "premium");
    });
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });

    const allGatedBody = {
      ...validBody,
      poolSize: 2,
      questions: [
        {
          ...validBody.questions[0],
          mediaUrl: "https://cdn.example.com/q.png",
          mediaKind: "IMAGE",
        },
        {
          prompt: "chart q",
          type: "CHART",
          points: 1,
          options: [],
          data: {
            chart: {
              kind: "PIE",
              tasks: { values: true, labels: true },
              series: [
                { label: "A", values: [50] },
                { label: "B", values: [50] },
              ],
            },
          },
        },
        {
          prompt: "classify q",
          type: "CLASSIFICATION",
          points: 1,
          options: [],
          data: {
            classification: {
              categories: [
                { id: "c1", label: "Cat 1" },
                { id: "c2", label: "Cat 2" },
              ],
              cards: [{ id: "k1", text: "card", categoryId: "c1" }],
            },
          },
        },
        {
          prompt: "group q",
          type: "GROUP",
          points: 1,
          options: [],
          data: {
            group: {
              children: [
                {
                  id: "child1",
                  type: "SINGLE_CHOICE",
                  prompt: "pick one",
                  points: 1,
                  options: [
                    { text: "A", isCorrect: true },
                    { text: "B", isCorrect: false },
                  ],
                },
              ],
            },
          },
        },
      ],
    };

    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    const adminRes = await PUT(makeReq(allGatedBody), params);
    expect(adminRes.status).toBe(200);
    expect(prismaMock.quiz.upsert).toHaveBeenCalledTimes(1);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledTimes(5);
    for (const call of mockedRequireFeatureForTier.mock.calls) {
      expect(call[2]).toEqual({ isAdmin: true });
    }

    for (const user of [
      { id: "u-owner", role: "teacher" },
      { id: "u-co", role: "teacher" },
    ]) {
      mockedRequirePermission.mockResolvedValue({ user } as never);
      const res = await PUT(makeReq(allGatedBody), params);
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe("FEATURE_LOCKED");
    }
    expect(prismaMock.quiz.upsert).toHaveBeenCalledTimes(1);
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

describe("PUT — diff-update by id (#45)", () => {
  function armTx(existing: Array<{ id: string; options: Array<{ id: string }> }>) {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.findMany.mockResolvedValue(existing as never);
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.questionOption.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.update.mockResolvedValue({ id: "updated" } as never);
    prismaMock.questionOption.update.mockResolvedValue({ id: "opt-updated" } as never);
  }

  const baseQ = (
    id: string | undefined,
    opts: Array<{ id?: string; text: string; isCorrect: boolean }>,
  ) => ({
    ...(id !== undefined ? { id } : {}),
    prompt: "Edited?",
    type: "SINGLE_CHOICE",
    points: 2,
    options: opts,
  });

  it("(a) payload with existing ids updates each question in place, no deleteMany, no create", async () => {
    armTx([
      { id: "que1", options: [{ id: "o1" }, { id: "o2" }] },
      { id: "que2", options: [{ id: "o3" }, { id: "o4" }] },
    ]);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          baseQ("que1", [
            { id: "o1", text: "A", isCorrect: true },
            { id: "o2", text: "B", isCorrect: false },
          ]),
          baseQ("que2", [
            { id: "o3", text: "C", isCorrect: false },
            { id: "o4", text: "D", isCorrect: true },
          ]),
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.question.update).toHaveBeenCalledTimes(2);
    expect(prismaMock.question.update.mock.calls[0][0].where).toEqual({
      id: "que1",
      quizId: "q1",
    });
    expect(prismaMock.question.update.mock.calls[1][0].where).toEqual({
      id: "que2",
      quizId: "q1",
    });
    expect(prismaMock.question.create).not.toHaveBeenCalled();
    expect(prismaMock.question.deleteMany).not.toHaveBeenCalled();
  });

  it("(b) new question without id is created", async () => {
    armTx([{ id: "que1", options: [{ id: "o1" }, { id: "o2" }] }]);
    prismaMock.question.create.mockResolvedValue({
      id: "que-new",
      options: [{ id: "o-new-1" }, { id: "o-new-2" }],
    } as never);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          baseQ("que1", [
            { id: "o1", text: "A", isCorrect: true },
            { id: "o2", text: "B", isCorrect: false },
          ]),
          baseQ(undefined, [
            { text: "X", isCorrect: true },
            { text: "Y", isCorrect: false },
          ]),
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.question.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.question.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.question.deleteMany).not.toHaveBeenCalled();
  });

  it("(c) question missing from payload is deleted, and only it", async () => {
    armTx([
      { id: "que1", options: [{ id: "o1" }, { id: "o2" }] },
      { id: "que2", options: [{ id: "o3" }, { id: "o4" }] },
    ]);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          baseQ("que1", [
            { id: "o1", text: "A", isCorrect: true },
            { id: "o2", text: "B", isCorrect: false },
          ]),
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.question.deleteMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.question.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["que2"] }, quizId: "q1" },
    });
  });

  it("(d) foreign id not in this quiz is created, never updated", async () => {
    armTx([{ id: "que1", options: [{ id: "o1" }, { id: "o2" }] }]);
    prismaMock.question.create.mockResolvedValue({
      id: "que-created",
      options: [{ id: "o-c1" }, { id: "o-c2" }],
    } as never);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          baseQ("foreign-q", [
            { id: "foreign-o1", text: "A", isCorrect: true },
            { id: "foreign-o2", text: "B", isCorrect: false },
          ]),
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.question.update).not.toHaveBeenCalled();
    expect(prismaMock.question.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.question.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["que1"] }, quizId: "q1" },
    });
  });

  it("(e) same id twice: first updates, second is created", async () => {
    armTx([{ id: "que1", options: [{ id: "o1" }, { id: "o2" }] }]);
    prismaMock.question.create.mockResolvedValue({
      id: "que-dup-new",
      options: [{ id: "o-d1" }, { id: "o-d2" }],
    } as never);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          baseQ("que1", [
            { id: "o1", text: "A", isCorrect: true },
            { id: "o2", text: "B", isCorrect: false },
          ]),
          baseQ("que1", [
            { id: "o1", text: "A2", isCorrect: true },
            { id: "o2", text: "B2", isCorrect: false },
          ]),
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.question.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.question.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.question.deleteMany).not.toHaveBeenCalled();
  });

  it("(f) options: kept id updated, new created, removed deleted, foreign option id created", async () => {
    armTx([
      { id: "que1", options: [{ id: "o1" }, { id: "o2" }] },
      { id: "que2", options: [{ id: "o-other-q" }, { id: "o-other-q2" }] },
    ]);
    prismaMock.questionOption.create
      .mockResolvedValueOnce({ id: "o-new-1" } as never)
      .mockResolvedValueOnce({ id: "o-new-2" } as never);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          baseQ("que1", [
            { id: "o1", text: "Kept", isCorrect: true },
            { text: "Brand new", isCorrect: false },
            { id: "o-other-q", text: "From other question", isCorrect: false },
          ]),
          baseQ("que2", [
            { id: "o-other-q", text: "Still in q2", isCorrect: true },
            { id: "o-other-q2", text: "Still in q2 b", isCorrect: false },
          ]),
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.questionOption.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["o2"] }, questionId: "que1" },
    });
    expect(prismaMock.questionOption.update).toHaveBeenCalledTimes(3); // o1, o-other-q, o-other-q2
    expect(prismaMock.questionOption.create).toHaveBeenCalledTimes(2); // new + foreign o-other-q on que1
  });

  it("(g) response lists { id, optionIds } in payload order", async () => {
    armTx([{ id: "que1", options: [{ id: "o1" }, { id: "o2" }] }]);
    prismaMock.question.create.mockResolvedValue({
      id: "que-new",
      options: [{ id: "o-n1" }, { id: "o-n2" }],
    } as never);
    prismaMock.questionOption.create.mockResolvedValueOnce({ id: "o-added" } as never);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          baseQ(undefined, [
            { text: "N1", isCorrect: true },
            { text: "N2", isCorrect: false },
          ]),
          baseQ("que1", [
            { text: "Added first", isCorrect: false },
            { id: "o2", text: "Kept second", isCorrect: true },
            { id: "o1", text: "Kept third", isCorrect: false },
          ]),
        ],
      }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: {
        ok: true,
        questions: [
          { id: "que-new", optionIds: ["o-n1", "o-n2"] },
          { id: "que1", optionIds: ["o-added", "o2", "o1"] },
        ],
      },
    });
  });

  it("(h) type change on a kept id updates the row in place", async () => {
    armTx([{ id: "que1", options: [{ id: "o1" }, { id: "o2" }] }]);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          {
            id: "que1",
            prompt: "The <1>.",
            type: "FILL_BLANK",
            points: 1,
            data: { blanks: [{ accept: ["cat"] }] },
            options: [],
          },
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.question.update).toHaveBeenCalledTimes(1);
    expect(prismaMock.question.update.mock.calls[0][0].data.type).toBe("FILL_BLANK");
    expect(prismaMock.questionOption.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["o1", "o2"] }, questionId: "que1" },
    });
  });

  it("(i) cleared nullable fields on a kept question and option are written as null / JsonNull", async () => {
    armTx([{ id: "que1", options: [{ id: "o1" }, { id: "o2" }] }]);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          {
            id: "que1",
            prompt: "Cleared",
            type: "SINGLE_CHOICE",
            points: 1,
            options: [
              { id: "o1", text: "A", isCorrect: true },
              { id: "o2", text: "B", isCorrect: false },
            ],
          },
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.question.update).toHaveBeenCalledWith({
      where: { id: "que1", quizId: "q1" },
      select: { id: true },
      data: expect.objectContaining({
        explanation: null,
        atSeconds: null,
        data: Prisma.JsonNull,
        mediaUrl: null,
        mediaKind: null,
      }),
    });
    expect(prismaMock.questionOption.update).toHaveBeenCalledWith({
      where: { id: "o1", questionId: "que1" },
      select: { id: true },
      data: expect.objectContaining({
        mediaUrl: null,
        mediaKind: null,
      }),
    });
  });

  it("(j) reordering questions and options updates sortOrder to payload position", async () => {
    armTx([
      { id: "qA", options: [{ id: "a1" }, { id: "a2" }] },
      { id: "qB", options: [{ id: "b1" }, { id: "b2" }] },
    ]);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: true,
        questions: [
          baseQ("qB", [
            { id: "b2", text: "B2", isCorrect: false },
            { id: "b1", text: "B1", isCorrect: true },
          ]),
          baseQ("qA", [
            { id: "a1", text: "A1", isCorrect: true },
            { id: "a2", text: "A2", isCorrect: false },
          ]),
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    const qCalls = prismaMock.question.update.mock.calls.map((c) => c[0]);
    expect(qCalls.find((c) => c.where.id === "qB")?.data.sortOrder).toBe(0);
    expect(qCalls.find((c) => c.where.id === "qA")?.data.sortOrder).toBe(1);

    const oCalls = prismaMock.questionOption.update.mock.calls.map((c) => c[0]);
    expect(oCalls.find((c) => c.where.id === "b2")?.data.sortOrder).toBe(0);
    expect(oCalls.find((c) => c.where.id === "b1")?.data.sortOrder).toBe(1);
    expect(oCalls.find((c) => c.where.id === "a1")?.data.sortOrder).toBe(0);
    expect(oCalls.find((c) => c.where.id === "a2")?.data.sortOrder).toBe(1);
  });
});

// ── Index media JSONB của quiz (spec 2026-08-08 §7, pha C) ──────────────────
describe("PUT — index media JSONB", () => {
  function armSave() {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.update.mockResolvedValue({});
    prismaMock.question.deleteMany.mockResolvedValue({ count: 0 });
    prismaMock.question.create.mockResolvedValue({ id: "que1" });
  }

  it("ghi ref QUIZ cho thẻ classification (ổ JSONB pha B cố ý hoãn sang pha C)", async () => {
    armSave();
    const res = await PUT(
      makeReq({
        passingScore: 50,
        required: false,
        questions: [
          {
            prompt: "p",
            type: "CLASSIFICATION",
            options: [],
            data: {
              classification: {
                categories: [
                  { id: "c1", label: "A" },
                  { id: "c2", label: "B" },
                ],
                cards: [
                  {
                    id: "k1",
                    categoryId: "c1",
                    mediaUrl: "https://cdn/card.png",
                    mediaKind: "IMAGE",
                  },
                ],
              },
            },
          },
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [{ lessonId: "l1", source: "QUIZ", usageKey: "https://cdn/card.png", assetId: null }],
    });
  });

  it("ghi ref cho media của cặp MATCHING và option INLINE của con GROUP", async () => {
    armSave();
    await PUT(
      makeReq({
        passingScore: 50,
        required: false,
        questions: [
          {
            prompt: "p",
            type: "MATCHING",
            options: [],
            data: {
              pairs: [
                { left: "a", right: "b", leftMedia: { url: "https://cdn/l.png", kind: "IMAGE" } },
                { left: "c", right: "d" },
              ],
            },
          },
        ],
      }),
      params,
    );
    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [{ lessonId: "l1", source: "QUIZ", usageKey: "https://cdn/l.png", assetId: null }],
    });
  });

  it("KHÔNG ghi ref cho mediaUrl cấp câu hỏi — pha B đã đếm từ cột SQL (chống đếm đôi)", async () => {
    armSave();
    await PUT(
      makeReq({
        passingScore: 50,
        required: false,
        questions: [
          {
            prompt: "p",
            type: "SINGLE_CHOICE",
            mediaUrl: "https://cdn/q.png",
            mediaKind: "IMAGE",
            options: [
              { text: "a", isCorrect: true, mediaUrl: "https://cdn/o.png", mediaKind: "IMAGE" },
              { text: "b", isCorrect: false },
            ],
          },
        ],
      }),
      params,
    );
    expect(prismaMock.mediaBodyRef.createMany).not.toHaveBeenCalled();
  });

  it("neo theo source QUIZ — KHÔNG được cuốn ref của thân bài cùng lessonId", async () => {
    armSave();
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "cu" }]);
    await PUT(
      makeReq({
        passingScore: 50,
        required: false,
        questions: [
          {
            prompt: "p",
            type: "SINGLE_CHOICE",
            options: [
              { text: "a", isCorrect: true },
              { text: "b", isCorrect: false },
            ],
          },
        ],
      }),
      params,
    );
    expect(prismaMock.mediaBodyRef.deleteMany).toHaveBeenCalledWith({
      where: { lessonId: "l1", source: "QUIZ" },
    });
    expect(prismaMock.mediaBodyRef.deleteMany).not.toHaveBeenCalledWith({
      where: { lessonId: "l1" },
    });
  });
});

describe("DELETE /api/lessons/[id]/quiz", () => {
  it("xoá ref QUIZ — ref neo theo lessonId nên KHÔNG cascade theo quiz", async () => {
    // Question cascade từ Quiz, nhưng MediaBodyRef neo `lessonId` (một bài học có
    // HAI nguồn ref). Bỏ bước này thì ảnh cũ vĩnh viễn bị 409 chặn dù quiz đã
    // biến mất — một phantom không có đường sửa từ UI.
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.deleteMany.mockResolvedValue({ count: 1 });
    prismaMock.mediaBodyRef.findMany.mockResolvedValue([{ usageKey: "https://cdn/card.png" }]);

    const res = await DELETE(makeReq(), params);

    expect(res.status).toBe(200);
    expect(prismaMock.mediaBodyRef.deleteMany).toHaveBeenCalledWith({
      where: { lessonId: "l1", source: "QUIZ" },
    });
  });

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

  it("500s when the delete fails", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    prismaMock.quiz.deleteMany.mockRejectedValue(new Error("db down"));

    const res = await DELETE(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(body.success).toBe(false);
  });
});

// D-251 + D-213: whether a learner may read the transcript is a per-ROLE and
// per-STATE decision (guest / learner-mid-quiz / learner-after-submit / owner
// preview), so every branch is covered here. The leak that matters is the server
// SHIPPING the text early — a client-side hide would be defeated by DevTools — so
// the negative cases assert the raw text is absent from the whole payload.
describe("GET /api/lessons/[id]/quiz — audio transcript (D-251)", () => {
  const TEXT = "Woman: Good morning.";

  const audioQuiz = (data: unknown) => ({
    id: "q1",
    lessonId: "l1",
    passingScore: 70,
    required: true,
    questions: [
      {
        id: "qa",
        type: "SINGLE_CHOICE",
        prompt: "What did you hear?",
        explanation: "e",
        points: 1,
        sortOrder: 0,
        atSeconds: null,
        data,
        mediaUrl: "https://cdn.example/listening.mp3",
        mediaKind: "AUDIO",
        options: [{ id: "o1", text: "A", isCorrect: true, sortOrder: 0 }],
      },
    ],
  });

  /** A learner who already completed the quiz — the state that reveals the key. */
  function seedCompletedAttempt() {
    prismaMock.lessonProgress.findUnique.mockResolvedValue({
      status: "COMPLETED",
      score: 100,
      completedAt: new Date(),
    } as never);
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        id: "a1",
        score: 100,
        passed: true,
        createdAt: new Date(),
        answers: { qa: ["o1"] },
        durationSeconds: 30,
      },
    ] as never);
  }

  it("withholds an after_submit transcript from a learner who has not submitted", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(audioQuiz({ audioTranscript: TEXT }));
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].audioTranscript).toBeNull();
    expect(JSON.stringify(body)).not.toContain("Good morning");
  });

  it("serves an always transcript to a learner before submitting", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(
      audioQuiz({ audioTranscript: TEXT, audioTranscriptReveal: "always" }),
    );
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].audioTranscript).toBe(TEXT);
  });

  it("serves an after_submit transcript once the learner has a completed attempt", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(audioQuiz({ audioTranscript: TEXT }));
    seedCompletedAttempt();

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].audioTranscript).toBe(TEXT);
  });

  it("falls back to the asset transcript when the question has no override", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(audioQuiz({ audioTranscriptReveal: "always" }));
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);
    mockedLoadAssetTranscripts.mockResolvedValue(
      new Map([["https://cdn.example/listening.mp3", "From the file"]]),
    );

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].audioTranscript).toBe("From the file");
  });

  it("gives the owner the transcript regardless of reveal (author preview)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-teacher", role: "teacher" } } as never);
    mockedGetLessonGate.mockResolvedValue(ownerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(audioQuiz({ audioTranscript: TEXT }));
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

    const body = await (await GET(makeReq(), params)).json();

    // The owner branch returns the untouched record, so the override is in `data`.
    expect(body.data.questions[0].data.audioTranscript).toBe(TEXT);
  });

  it("omits the field entirely for a question with no audio", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-stu", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(learnerGate as never);
    prismaMock.quiz.findUnique.mockResolvedValue(sampleQuiz);
    prismaMock.lessonProgress.findUnique.mockResolvedValue(null);

    const body = await (await GET(makeReq(), params)).json();

    expect(body.data.questions[0].audioTranscript).toBeUndefined();
  });
});

describe("course edit log on /api/lessons/[id]/quiz", () => {
  const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

  it("PUT records UPDATE QUIZ with lessonId", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.findUnique.mockResolvedValue({ title: "Bài Quiz" } as never);

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: false,
        questions: [
          {
            prompt: "Q1",
            type: "MULTIPLE_CHOICE",
            points: 1,
            options: [
              { text: "A", isCorrect: true },
              { text: "B", isCorrect: false },
            ],
          },
        ],
      }),
      params,
    );
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "QUIZ",
      targetId: "l1",
      targetLabel: expect.any(Function),
      action: "UPDATE",
      fields: [],
      lessonId: "l1",
    });
    const labelFn = mockedRecordCourseEdit.mock.calls[0][0].targetLabel as () => Promise<unknown>;
    await expect(labelFn()).resolves.toBe("Bài Quiz");
  });

  it("PUT returns 200 when the label lookup fails", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });
    prismaMock.lesson.findUnique.mockRejectedValueOnce(new Error("label lookup failed"));

    const res = await PUT(
      makeReq({
        passingScore: 70,
        required: false,
        questions: [
          {
            prompt: "Q1",
            type: "MULTIPLE_CHOICE",
            points: 1,
            options: [
              { text: "A", isCorrect: true },
              { text: "B", isCorrect: false },
            ],
          },
        ],
      }),
      params,
    );
    expect(res.status).toBe(200);
  });

  it("DELETE records DELETE QUIZ with lessonId", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ title: "Bài Quiz" } as never);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "QUIZ",
      targetId: "l1",
      targetLabel: expect.any(Function),
      action: "DELETE",
      lessonId: "l1",
    });
    const labelFn = mockedRecordCourseEdit.mock.calls[0][0].targetLabel as () => Promise<unknown>;
    await expect(labelFn()).resolves.toBe("Bài Quiz");
  });
});
