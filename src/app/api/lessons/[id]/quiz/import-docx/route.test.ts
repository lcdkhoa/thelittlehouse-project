import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
vi.mock("@/lib/docx-quiz-parser", () => ({ parseDocxQuiz: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { getLessonContext } from "@/lib/course-access";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { parseDocxQuiz } from "@/lib/docx-quiz-parser";
import { recordCourseEdit } from "@/lib/course-edit-log";

// Only used to prove the old actor-tier `withFeature` behaviour would fail;
// the owner-tier route itself reads the caller via `requirePermission`.
const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedParseDocxQuiz = vi.mocked(parseDocxQuiz);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

const lessonCtx = {
  lessonId: "l1",
  moduleId: "m1",
  courseId: "c1",
  ownerId: "u-teacher",
  ownerTier: "premium",
};
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** A minimal buffer that begins with the ZIP local-file-header magic "PK\x03\x04". */
function docxBytes(): Uint8Array {
  return new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
}

function makeReq(file: File | null): NextRequest {
  const fd = new FormData();
  if (file) fd.set("file", file);
  return {
    headers: new Headers(),
    method: "POST",
    url: "http://localhost/api/lessons/l1/quiz/import-docx",
    formData: async () => fd,
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "l1" }) };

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
});

describe("POST /api/lessons/[id]/quiz/import-docx", () => {
  it("parses an uploaded .docx and returns the draft quiz", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    const parsed = { questions: [{ prompt: "Q1", options: [] }], warnings: [] };
    mockedParseDocxQuiz.mockResolvedValue(parsed as never);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: parsed });
    expect(mockedParseDocxQuiz).toHaveBeenCalledOnce();
  });

  it("403 FEATURE_LOCKED when owner is on free tier", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "free" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "free" },
    } as never);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(mockedParseDocxQuiz).not.toHaveBeenCalled();
  });

  it("200 when owner is on premium tier", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "premium" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "premium" },
    } as never);
    mockedParseDocxQuiz.mockResolvedValue({ questions: [{ prompt: "Q1" }], warnings: [] } as never);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(200);
    expect(mockedParseDocxQuiz).toHaveBeenCalledOnce();
  });

  it("200 for ACCEPTED co-teacher on free tier when owner is premium", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-co", role: "teacher", tier: "free" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-co", role: "teacher", tier: "free" },
    } as never);
    mockedParseDocxQuiz.mockResolvedValue({ questions: [{ prompt: "Q1" }], warnings: [] } as never);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(200);
    expect(mockedParseDocxQuiz).toHaveBeenCalledOnce();
  });

  it("403 FEATURE_LOCKED for co-teacher on premium tier when owner is free", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-co", role: "teacher", tier: "premium" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-co", role: "teacher", tier: "premium" },
    } as never);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(mockedParseDocxQuiz).not.toHaveBeenCalled();
  });

  it("200 for admin even when owner is on free tier", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-admin", role: "admin", tier: "free" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-admin", role: "admin", tier: "free" },
    } as never);
    mockedParseDocxQuiz.mockResolvedValue({ questions: [{ prompt: "Q1" }], warnings: [] } as never);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(200);
    expect(mockedParseDocxQuiz).toHaveBeenCalledOnce();
  });

  it("401 when signed out", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(401, "Authentication required"));

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(401);
    expect(mockedParseDocxQuiz).not.toHaveBeenCalled();
  });

  it("403 when teacher is not on the course", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-stranger", role: "teacher", tier: "premium" },
    } as never);
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(403);
    expect(mockedParseDocxQuiz).not.toHaveBeenCalled();
  });

  it("401 when signed out on a free-owner course (not FEATURE_LOCKED)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(401, "Authentication required"));

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    const body = await res.json();
    expect(res.status).toBe(401);
    expect(body.code).not.toBe("FEATURE_LOCKED");
    expect(mockedParseDocxQuiz).not.toHaveBeenCalled();
  });

  it("403 when teacher is not on a free-owner course (not FEATURE_LOCKED)", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-stranger", role: "teacher", tier: "premium" },
    } as never);
    mockedGetLessonContext.mockResolvedValue({ ...lessonCtx, ownerTier: "free" } as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.code).not.toBe("FEATURE_LOCKED");
    expect(mockedParseDocxQuiz).not.toHaveBeenCalled();
  });

  it("404 when the lesson does not exist (even for free caller)", async () => {
    mockedGetAuthContext.mockResolvedValue({
      user: { id: "u-teacher", role: "teacher", tier: "free" },
    } as never);
    mockedGetLessonContext.mockResolvedValue(null);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(404);
  });

  it("400 when no file field is present", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);

    const res = await POST(makeReq(null), params);
    expect(res.status).toBe(400);
  });

  it("415 when the file is not a .docx by name", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);

    const file = new File([docxBytes()], "test.pdf", { type: "" });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(415);
  });

  it("422 when the parser finds no questions", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
    mockedParseDocxQuiz.mockResolvedValue({ questions: [], warnings: [] } as never);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(422);
  });

  it("does not record an edit (import does not persist)", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", impersonatedBy: null },
    } as never);
    mockedParseDocxQuiz.mockResolvedValue({ questions: [{ prompt: "Q?" }], warnings: [] } as never);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).not.toHaveBeenCalled();
  });
});
