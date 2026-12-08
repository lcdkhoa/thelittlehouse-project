import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: { lesson: { findUnique: vi.fn() } },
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
  return { AuthError, requirePermission: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonContext: vi.fn() }));
vi.mock("@/lib/entitlements", () => ({ requireFeature: vi.fn() }));
vi.mock("@/lib/docx-quiz-parser", () => ({ parseDocxQuiz: vi.fn() }));
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getLessonContext } from "@/lib/course-access";
import { requireFeature } from "@/lib/entitlements";
import { parseDocxQuiz } from "@/lib/docx-quiz-parser";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedRequireFeature = vi.mocked(requireFeature);
const mockedParseDocxQuiz = vi.mocked(parseDocxQuiz);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

const lessonCtx = { lessonId: "l1", moduleId: "m1", courseId: "c1", ownerId: "u-teacher" };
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
  mockedRequireFeature.mockResolvedValue(undefined);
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

  it("403 when the feature gate rejects", async () => {
    mockedRequireFeature.mockRejectedValue(new AuthError(403, "Upgrade required"));

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(403);
    expect(mockedParseDocxQuiz).not.toHaveBeenCalled();
  });

  it("404 when the lesson does not exist", async () => {
    mockedGetLessonContext.mockResolvedValue(null);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(404);
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(403);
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

  it("records IMPORT QUIZ on success", async () => {
    mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", impersonatedBy: null },
    } as never);
    mockedParseDocxQuiz.mockResolvedValue({ questions: [{ prompt: "Q?" }], warnings: [] } as never);
    vi.mocked(prisma.lesson.findUnique).mockResolvedValue({ title: "Bài Import" } as never);

    const file = new File([docxBytes()], "test.docx", { type: DOCX_MIME });
    const res = await POST(makeReq(file), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-teacher", impersonatedBy: null },
      targetType: "QUIZ",
      targetId: "l1",
      targetLabel: "Bài Import",
      action: "IMPORT",
      lessonId: "l1",
    });
  });
});
