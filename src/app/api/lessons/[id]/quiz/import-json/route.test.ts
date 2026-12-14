import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * POST /api/lessons/[id]/quiz/import-json — parse JSON into a reviewable draft.
 * Uses the real parser; lesson context + permission are mocked.
 */

vi.mock("@/lib/prisma", () => ({
  prisma: {
    lesson: { findUnique: vi.fn() },
    plan: { findMany: vi.fn() },
    feature: { findMany: vi.fn() },
  },
}));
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
  return { AuthError, getAuthContext: vi.fn(), requirePermission: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonContext: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext } from "@/lib/course-access";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";

// Only used to prove the old actor-tier `withFeature` behaviour would fail;
// the owner-tier route itself reads the caller via `requirePermission`.
const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

const lessonCtx = {
  lessonId: "l1",
  moduleId: "m1",
  courseId: "c1",
  ownerId: "u-teacher",
  ownerTier: "premium",
};
const params = { params: Promise.resolve({ id: "l1" }) };

function jsonFile(content: unknown, name = "quiz.json"): File {
  return new File([JSON.stringify(content)], name, { type: "application/json" });
}

function makeReq(file: File | null): NextRequest {
  const fd = new FormData();
  if (file) fd.set("file", file);
  return {
    headers: new Headers(),
    method: "POST",
    url: "http://localhost/api/lessons/l1/quiz/import-json",
    formData: async () => fd,
  } as unknown as NextRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  invalidateEntitlements();
  vi.mocked(prisma.plan.findMany).mockResolvedValue([
    { key: "free", name: "Free", rank: 0, isActive: true, features: [] },
    {
      key: "premium",
      name: "Premium",
      rank: 1,
      isActive: true,
      features: [{ enabled: true, value: null, feature: { key: "quiz_import_docx" } }],
    },
    {
      key: "ultra",
      name: "Ultra",
      rank: 2,
      isActive: true,
      features: [{ enabled: true, value: null, feature: { key: "quiz_import_docx" } }],
    },
  ] as never);
  vi.mocked(prisma.feature.findMany).mockResolvedValue([
    { key: "quiz_import_docx", name: "quiz_import_docx", valueType: "boolean", enumOptions: [] },
  ] as never);
  mockedGetAuthContext.mockResolvedValue({
    user: { id: "u-teacher", role: "teacher", tier: "premium" },
  } as never);
  mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
  mockedRequirePermission.mockResolvedValue({
    user: { id: "u-teacher", role: "teacher", tier: "premium" },
  } as never);
});

describe("POST /api/lessons/[id]/quiz/import-json", () => {
  it("parses a valid JSON upload into wire-shaped questions", async () => {
    const payload = [{ question: "Q1?", answers: ["A", "B"], correct: "1" }];
    const res = await POST(makeReq(jsonFile(payload)), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.validCount).toBe(1);
    expect(body.data.questions).toHaveLength(1);
    expect(body.data.questions[0]).toMatchObject({
      prompt: "Q1?",
      type: "SINGLE_CHOICE",
      points: 1,
      options: [
        { text: "A", isCorrect: true },
        { text: "B", isCorrect: false },
      ],
    });
  });

  it("returns MULTIPLE_CHOICE when correct lists more than one answer", async () => {
    const payload = [{ question: "Q?", answers: ["A", "B", "C"], correct: "2,1" }];
    const res = await POST(makeReq(jsonFile(payload)), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.questions[0].type).toBe("MULTIPLE_CHOICE");
    expect(body.data.questions[0].options).toEqual([
      { text: "A", isCorrect: true },
      { text: "B", isCorrect: true },
      { text: "C", isCorrect: false },
    ]);
  });

  it("403 FEATURE_LOCKED when owner is on free tier", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "free" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "free" },
    } as never);

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
  });

  it("200 when owner is on premium tier", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "premium" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "premium" },
    } as never);

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(200);
  });

  it("200 for ACCEPTED co-teacher on free tier when owner is premium", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-co", role: "teacher", tier: "free" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-co", role: "teacher", tier: "free" },
    } as never);

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(200);
  });

  it("403 FEATURE_LOCKED for co-teacher on premium tier when owner is free", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-co", role: "teacher", tier: "premium" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-co", role: "teacher", tier: "premium" },
    } as never);

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
  });

  it("200 for admin even when owner is on free tier", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-admin", role: "admin", tier: "free" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-admin", role: "admin", tier: "free" },
    } as never);

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(200);
  });

  it("401 when signed out", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(401);
  });

  it("403 when teacher is not on the course", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-stranger", role: "teacher", tier: "premium" },
    } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(403);
  });

  it("401 when signed out on a free-owner course (not FEATURE_LOCKED)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    const body = await res.json();
    expect(res.status).toBe(401);
    expect(body.code).not.toBe("FEATURE_LOCKED");
  });

  it("403 when teacher is not on a free-owner course (not FEATURE_LOCKED)", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-stranger", role: "teacher", tier: "premium" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.code).not.toBe("FEATURE_LOCKED");
  });

  it("returns 404 when the lesson does not exist (even for free caller)", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "free" },
    } as never);
    mockedGetLessonContext.mockResolvedValue(null);

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(404);
  });

  it("returns 400 when no file field is present", async () => {
    const res = await POST(makeReq(null), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("MISSING_FILE");
  });

  it("does not record an edit (import does not persist)", async () => {
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", impersonatedBy: null },
    } as never);

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).not.toHaveBeenCalled();
  });
});
