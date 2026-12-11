import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-route tests for /api/lessons/[id]/assignment (GET/PUT/DELETE). Owner/admin
 * write; a non-null rubric is plan-gated (grading_rubric) and its criteria must
 * sum to maxPoints.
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
  const getAuthContext = vi.fn();
  const requireAuth = vi.fn(async (req) => {
    const ctx = await getAuthContext(req);
    if (!ctx?.user) throw new AuthError(401, "Authentication required");
    return ctx.user;
  });
  return { AuthError, getAuthContext, requireAuth, requirePermission: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({
  getLessonGate: vi.fn(),
  getLessonContext: vi.fn(),
}));

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));
vi.mock("@/configs/features", () => ({ FEATURES: { GRADING_RUBRIC: "grading_rubric" } }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { DELETE, GET, PUT } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext, getLessonGate } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { enforceRateLimit } from "@/lib/rate-limit";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedRequireFeature = vi.mocked(requireFeatureForTier);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

function makeReq(body?: unknown, search = ""): NextRequest {
  const url = `http://localhost/api/lessons/l1/assignment${search}`;
  return {
    headers: new Headers(),
    nextUrl: new URL(url),
    json: async () => body,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

function openGate(over: Record<string, unknown> = {}) {
  return {
    courseId: "c1",
    ownerId: "u-owner",
    canView: true,
    isOwnerOrAdmin: true,
    lock: { locked: false },
    type: "ASSIGNMENT",
    completionRule: "SUBMIT_ASSIGNMENT",
    ...over,
  } as never;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedGetAuthContext.mockResolvedValue({ user: { id: "u", role: "student" } } as never);
});

describe("GET /api/lessons/[id]/assignment", () => {
  it("không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: false, canView: true }));
    prismaMock.assignment.findUnique.mockResolvedValue({ id: "a1", maxPoints: 100 });

    const res = await GET(makeReq(undefined, "?share=valid-share"), params);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.data).toBeUndefined();
  });

  it("học sinh ghi danh: 200 như cũ, không gọi rate limit khách", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: false, canView: true }));
    prismaMock.assignment.findUnique.mockResolvedValue({ id: "a1", maxPoints: 100 });

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedEnforceRateLimit).not.toHaveBeenCalled();
  });

  it("returns the assignment config", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: false }));
    prismaMock.assignment.findUnique.mockResolvedValue({ id: "a1", maxPoints: 100 });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "a1", maxPoints: 100, questions: null } });
  });

  it("P3-2: học sinh thấy hạn của lớp; giáo viên thấy hạn khoá", async () => {
    const courseDue = new Date("2026-10-01T00:00:00.000Z");
    const classDue = new Date("2026-12-01T00:00:00.000Z");
    prismaMock.assignment.findUnique.mockResolvedValue({
      id: "a1",
      dueAt: courseDue,
      questions: null,
    });
    const override = {
      windowSet: false,
      availableFrom: null,
      availableUntil: null,
      dueSet: true,
      dueAt: classDue,
      passwordSet: false,
      passwordHash: null,
    };

    mockedGetAuthContext.mockResolvedValue({ user: { id: "u", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(
      openGate({ isOwnerOrAdmin: false, lessonOverride: override }),
    );
    const studentBody = await (await GET(makeReq(), params)).json();
    expect(studentBody.data.dueAt).toBe(classDue.toISOString());

    mockedGetAuthContext.mockResolvedValue({ user: { id: "t", role: "teacher" } } as never);
    mockedGetLessonGate.mockResolvedValue(
      openGate({ isOwnerOrAdmin: true, lessonOverride: override }),
    );
    const teacherBody = await (await GET(makeReq(), params)).json();
    expect(teacherBody.data.dueAt).toBe(courseDue.toISOString());
  });

  it("returns 403 when locked for a non-owner", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(
      openGate({ isOwnerOrAdmin: false, lock: { locked: true } }),
    );

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("strips sample and explanation from questions for a student", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: false }));
    prismaMock.assignment.findUnique.mockResolvedValue({
      id: "a1",
      maxPoints: 5,
      questions: [
        {
          id: "q1",
          prompt: "P",
          inputKind: "SHORT",
          maxPoints: 5,
          sample: "secret",
          explanation: "why",
        },
      ],
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.questions).toEqual([
      { id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 5, hasAnswerKey: true },
    ]);
    expect(body.data.questions[0]).not.toHaveProperty("sample");
    expect(body.data.questions[0]).not.toHaveProperty("explanation");
  });

  it("T-13: a student gets the CHOICE options but not the answer key", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: false }));
    prismaMock.assignment.findUnique.mockResolvedValue({
      id: "a1",
      maxPoints: 5,
      questions: [
        {
          id: "q1",
          prompt: "P",
          inputKind: "CHOICE",
          maxPoints: 5,
          sample: "secret",
          choice: {
            multiple: true,
            options: [
              { id: "o1", text: "A" },
              { id: "o2", text: "B" },
            ],
            allowOther: true,
          },
        },
      ],
    });
    const body = await (await GET(makeReq(), params)).json();
    expect(body.data.questions[0].choice.multiple).toBe(true);
    expect(body.data.questions[0].choice.allowOther).toBe(true);
    expect(body.data.questions[0]).not.toHaveProperty("sample");
  });

  it("GET trả askRevisionReason", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u", role: "student" } } as never);
    mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: true }));
    prismaMock.assignment.findUnique.mockResolvedValue({
      id: "a1",
      maxPoints: 100,
      askRevisionReason: true,
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.askRevisionReason).toBe(true);
  });
});

describe("PUT /api/lessons/[id]/assignment", () => {
  it("upserts a config without a rubric (no feature gate)", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1" });

    const res = await PUT(makeReq({ maxPoints: 100, submissionTypes: ["TEXT"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.id).toBe("a1");
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("gates a rubric behind grading_rubric and validates the points sum", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1" });

    const res = await PUT(
      makeReq({
        maxPoints: 10,
        submissionTypes: ["TEXT"],
        rubric: { criteria: [{ title: "Clarity", maxPoints: 10 }] },
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(mockedRequireFeature).toHaveBeenCalledWith(expect.anything(), "grading_rubric", {
      isAdmin: false,
    });
  });

  it("on a free-tier owner: admin bypasses grading_rubric (200 + write); owner and co-teacher get 403 FEATURE_LOCKED", async () => {
    const { FeatureError } = await import("@/lib/entitlements-core");
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
    mockedRequireFeature.mockImplementation(async (tier, feature, opts) => {
      if (tier === "free" && !opts?.isAdmin) throw new FeatureError(feature, "premium");
    });
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1" });

    const payload = {
      maxPoints: 10,
      submissionTypes: ["TEXT"],
      rubric: { criteria: [{ title: "Clarity", maxPoints: 10 }] },
    };

    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    const adminRes = await PUT(makeReq(payload), params);
    expect(adminRes.status).toBe(200);
    expect(prismaMock.assignment.upsert).toHaveBeenCalledTimes(1);

    for (const user of [
      { id: "u-owner", role: "teacher" },
      { id: "u-co", role: "teacher" },
    ]) {
      mockedRequirePermission.mockResolvedValue({ user } as never);
      const res = await PUT(makeReq(payload), params);
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe("FEATURE_LOCKED");
    }
    expect(prismaMock.assignment.upsert).toHaveBeenCalledTimes(1);
  });

  it("returns 400 when rubric criteria do not sum to maxPoints", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);

    const res = await PUT(
      makeReq({
        maxPoints: 100,
        submissionTypes: ["TEXT"],
        rubric: { criteria: [{ title: "Clarity", maxPoints: 10 }] },
      }),
      params,
    );

    expect(res.status).toBe(400);
    expect(prismaMock.assignment.upsert).not.toHaveBeenCalled();
  });

  it("returns 400 on an empty submissionTypes (zod)", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);

    const res = await PUT(makeReq({ maxPoints: 100, submissionTypes: [] }), params);
    expect(res.status).toBe(400);
  });

  it("returns 400 when both questions and a rubric are provided", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);

    const res = await PUT(
      makeReq({
        maxPoints: 5,
        submissionTypes: ["TEXT"],
        questions: [{ id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 5 }],
        rubric: { criteria: [{ title: "Clarity", maxPoints: 5 }] },
      }),
      params,
    );

    expect(res.status).toBe(400);
    expect(prismaMock.assignment.upsert).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PUT(makeReq({ maxPoints: 100, submissionTypes: ["TEXT"] }), params);
    expect(res.status).toBe(403);
  });

  const choiceQuestion = {
    id: "q1",
    prompt: "Chọn",
    inputKind: "CHOICE",
    maxPoints: 5,
    choice: {
      multiple: false,
      options: [
        { id: "o1", text: "A" },
        { id: "o2", text: "B" },
      ],
      allowOther: false,
      explainLabel: "Vì sao?",
    },
  };

  // requirePermission is the role chokepoint: it resolves for the owner, an
  // ACCEPTED co-teacher and an admin, and throws 403 for anyone else.
  it("T-11: the teaching team saves a CHOICE question and its config reaches the DB intact", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1" });

    const res = await PUT(
      makeReq({ maxPoints: 5, submissionTypes: ["TEXT"], questions: [choiceQuestion] }),
      params,
    );
    expect(res.status).toBe(200);
    const saved = prismaMock.assignment.upsert.mock.calls[0][0].update
      .questions as unknown as unknown[];
    expect(saved[0]).toEqual(choiceQuestion);
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  // Review #7: one case per role. The route has no role branch of its own —
  // requirePermission decides (team-aware, ACCEPTED only; covered in auth.test)
  // — so these pin the CONTRACT: every role the chokepoint admits saves the
  // same CHOICE config, ungated, on the OWNER's free tier.
  it.each([
    ["teacher-owner", { id: "u-owner", role: "teacher", tier: "free" }],
    [
      "co-teacher ACCEPTED (own tier ultra, owner free)",
      { id: "u-co", role: "teacher", tier: "ultra" },
    ],
    ["admin", { id: "u-admin", role: "admin", tier: "free" }],
  ])("review #7: %s saves the CHOICE config intact, with no feature gate", async (_label, user) => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({ user } as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1" });

    const res = await PUT(
      makeReq({ maxPoints: 5, submissionTypes: ["TEXT"], questions: [choiceQuestion] }),
      params,
    );
    expect(res.status).toBe(200);
    const saved = prismaMock.assignment.upsert.mock.calls[0][0].update
      .questions as unknown as unknown[];
    expect(saved[0]).toEqual(choiceQuestion);
    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("review #7: a co-teacher whose invite is still PENDING is refused (403), nothing saved", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
    // courseTeamRole only counts status === "ACCEPTED" (D-139).
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PUT(
      makeReq({ maxPoints: 5, submissionTypes: ["TEXT"], questions: [choiceQuestion] }),
      params,
    );
    expect(res.status).toBe(403);
    expect(prismaMock.assignment.upsert).not.toHaveBeenCalled();
  });

  it("T-11: a CHOICE question without its config ⇒ 400, nothing saved", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    const { choice: _drop, ...bare } = choiceQuestion;

    const res = await PUT(
      makeReq({ maxPoints: 5, submissionTypes: ["TEXT"], questions: [bare] }),
      params,
    );
    expect(res.status).toBe(400);
    expect(prismaMock.assignment.upsert).not.toHaveBeenCalled();
  });

  it("T-11: a student is refused by requirePermission (403)", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PUT(
      makeReq({ maxPoints: 5, submissionTypes: ["TEXT"], questions: [choiceQuestion] }),
      params,
    );
    expect(res.status).toBe(403);
    expect(prismaMock.assignment.upsert).not.toHaveBeenCalled();
  });

  it("PUT lưu askRevisionReason true", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1" });

    const res = await PUT(
      makeReq({ maxPoints: 100, submissionTypes: ["TEXT"], askRevisionReason: true }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.assignment.upsert.mock.calls[0][0].update.askRevisionReason).toBe(true);
    expect(prismaMock.assignment.upsert.mock.calls[0][0].create.askRevisionReason).toBe(true);
  });

  it("PUT không gửi askRevisionReason thì không ghi đè cờ", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1" });

    const res = await PUT(makeReq({ maxPoints: 100, submissionTypes: ["TEXT"] }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.assignment.upsert.mock.calls[0][0].update).not.toHaveProperty(
      "askRevisionReason",
    );
    expect(prismaMock.assignment.upsert.mock.calls[0][0].create).not.toHaveProperty(
      "askRevisionReason",
    );
  });
});

describe("DELETE /api/lessons/[id]/assignment", () => {
  it("removes the assignment config (idempotent)", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.assignment.deleteMany.mockResolvedValue({ count: 1 });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { ok: true } });
    expect(prismaMock.assignment.deleteMany).toHaveBeenCalledWith({ where: { lessonId: "l1" } });
  });

  it("returns 404 when the lesson context is missing", async () => {
    mockedGetLessonContext.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

describe("course edit log on /api/lessons/[id]/assignment", () => {
  it("PUT records UPDATE ASSIGNMENT with lessonId", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.assignment.upsert.mockResolvedValue({ id: "a1" });
    prismaMock.lesson.findUnique.mockResolvedValue({ title: "Bài Tập" } as never);

    const res = await PUT(
      makeReq({
        maxPoints: 100,
        allowLate: true,
        submissionTypes: ["TEXT"],
        maxFileSizeMB: 10,
        maxFiles: 3,
      }),
      params,
    );
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "ASSIGNMENT",
      targetId: "l1",
      targetLabel: expect.any(Function),
      action: "UPDATE",
      fields: [],
      lessonId: "l1",
    });
    const labelFn = mockedRecordCourseEdit.mock.calls[0][0].targetLabel as () => Promise<unknown>;
    await expect(labelFn()).resolves.toBe("Bài Tập");
  });

  it("DELETE records DELETE ASSIGNMENT with lessonId", async () => {
    mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.lesson.findUnique.mockResolvedValue({ title: "Bài Tập" } as never);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "ASSIGNMENT",
      targetId: "l1",
      targetLabel: expect.any(Function),
      action: "DELETE",
      lessonId: "l1",
    });
    const labelFn = mockedRecordCourseEdit.mock.calls[0][0].targetLabel as () => Promise<unknown>;
    await expect(labelFn()).resolves.toBe("Bài Tập");
  });
});
