import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * POST /api/lessons/[id]/quiz/import-json — parse JSON into a reviewable draft.
 * Uses the real parser; lesson context + permission are mocked.
 */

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
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

vi.mock("@/lib/with-feature", async () => {
  const { handleApiError } = await import("@/lib/api-helpers");
  return {
    withFeature: (_key: string, handler: unknown) => {
      const h = handler as (req: NextRequest, ctx: unknown) => Promise<Response>;
      return async (req: NextRequest, ctx: unknown) => {
        try {
          return await h(req, ctx);
        } catch (error) {
          return handleApiError(error, `${req.method} ${new URL(req.url).pathname}`);
        }
      };
    },
  };
});

import { POST } from "./route";
import { AuthError, requirePermission } from "@/lib/auth";
import { getLessonContext } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedRequirePermission = vi.mocked(requirePermission);
const mockedGetLessonContext = vi.mocked(getLessonContext);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

const lessonCtx = { lessonId: "l1", moduleId: "m1", courseId: "c1", ownerId: "u-teacher" };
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
  mockedGetLessonContext.mockResolvedValue(lessonCtx as never);
  mockedRequirePermission.mockResolvedValue({ user: { id: "u-teacher" } } as never);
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

  it("returns 404 when the lesson does not exist", async () => {
    mockedGetLessonContext.mockResolvedValue(null);

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(404);
  });

  it("maps requirePermission AuthError to 403", async () => {
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(403);
  });

  it("returns 400 when no file field is present", async () => {
    const res = await POST(makeReq(null), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("MISSING_FILE");
  });

  it("records IMPORT QUIZ on success", async () => {
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-teacher", impersonatedBy: null },
    } as never);
    vi.mocked(prisma.lesson.findUnique).mockResolvedValue({ title: "Bài JSON" } as never);

    const res = await POST(
      makeReq(jsonFile([{ question: "Q?", answers: ["A", "B"], correct: "1" }])),
      params,
    );
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-teacher", impersonatedBy: null },
      targetType: "QUIZ",
      targetId: "l1",
      targetLabel: "Bài JSON",
      action: "IMPORT",
      lessonId: "l1",
    });
  });
});
