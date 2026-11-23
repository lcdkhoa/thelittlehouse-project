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

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));
vi.mock("@/lib/observability", () => ({ reportError: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { reportError } from "@/lib/observability";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetLessonGate = vi.mocked(getLessonGate);
const mockedReportError = vi.mocked(reportError);

type MockFn = ReturnType<typeof vi.fn>;

const recordingPrisma = prismaMock as unknown as {
  enrollment?: { findUnique: MockFn };
  checkpointFirstAnswer?: { createMany: MockFn };
};
const questionMock = prismaMock.question as unknown as { findMany?: MockFn };

function ensureRecordingMocks(): void {
  if (!recordingPrisma.enrollment) recordingPrisma.enrollment = { findUnique: vi.fn() };
  if (!recordingPrisma.checkpointFirstAnswer) {
    recordingPrisma.checkpointFirstAnswer = { createMany: vi.fn() };
  }
  if (!questionMock.findMany) questionMock.findMany = vi.fn();
}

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
  ensureRecordingMocks();
  vi.clearAllMocks();
  recordingPrisma.enrollment!.findUnique.mockResolvedValue(null);
  questionMock.findMany!.mockResolvedValue([]);
  recordingPrisma.checkpointFirstAnswer!.createMany.mockResolvedValue({ count: 0 });
});

describe("POST /api/lessons/[id]/quiz/check", () => {
  it("không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    mockedGetLessonGate.mockResolvedValue(gate as never);
    prismaMock.question.findFirst.mockResolvedValue(checkpointQuestion);

    const res = await POST(
      makeReq(
        { questionId: "que1", answers: ["o1"] },
        "http://localhost/api/lessons/l1/quiz/check?share=valid-tok",
      ),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.data).toBeUndefined();
  });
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

  it("học sinh ghi danh: ghi lần trả lời đầu với ordinal đúng", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...gate, type: "VIDEO" } as never);
    prismaMock.question.findFirst.mockResolvedValue({ ...checkpointQuestion, atSeconds: 30 });
    recordingPrisma.enrollment!.findUnique.mockResolvedValue({ id: "enr1" });
    questionMock.findMany!.mockResolvedValue([
      { id: "que0", atSeconds: 10, sortOrder: 1 },
      { id: "que1", atSeconds: 30, sortOrder: 2 },
    ]);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.correct).toBe(true);
    expect(recordingPrisma.checkpointFirstAnswer!.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: "u-stu",
          lessonId: "l1",
          ordinal: 2,
          questionId: "que1",
          atSeconds: 30,
          correct: true,
        },
      ],
      skipDuplicates: true,
    });
  });

  it("trả lời sai rồi đúng: lần 2 vẫn gọi createMany với skipDuplicates (DB giữ lần đầu)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...gate, type: "VIDEO" } as never);
    prismaMock.question.findFirst.mockResolvedValue({ ...checkpointQuestion, atSeconds: 10 });
    recordingPrisma.enrollment!.findUnique.mockResolvedValue({ id: "enr1" });
    questionMock.findMany!.mockResolvedValue([
      { id: "que1", atSeconds: 10, sortOrder: 1 },
      { id: "que0", atSeconds: 30, sortOrder: 2 },
    ]);

    await POST(makeReq({ questionId: "que1", answers: ["o2"] }), params);
    await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);

    const createMany = recordingPrisma.checkpointFirstAnswer!.createMany;
    expect(createMany).toHaveBeenCalledTimes(2);
    const first = createMany.mock.calls[0][0] as {
      data: { correct: boolean; ordinal: number; atSeconds: number }[];
      skipDuplicates: boolean;
    };
    expect(first.skipDuplicates).toBe(true);
    expect(first.data[0]).toMatchObject({ ordinal: 1, atSeconds: 10, correct: false });
    expect(createMany.mock.calls[1][0]).toMatchObject({ skipDuplicates: true });
  });

  it("recordOnly ⇒ trả {recorded:true}, không có correct", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...gate, type: "VIDEO" } as never);
    prismaMock.question.findFirst.mockResolvedValue({ ...checkpointQuestion, atSeconds: 30 });
    recordingPrisma.enrollment!.findUnique.mockResolvedValue({ id: "enr1" });
    questionMock.findMany!.mockResolvedValue([
      { id: "que0", atSeconds: 10, sortOrder: 1 },
      { id: "que1", atSeconds: 30, sortOrder: 2 },
    ]);

    const res = await POST(
      makeReq({ questionId: "que1", answers: ["o1"], recordOnly: true }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { recorded: true } });
    expect(body.data.correct).toBeUndefined();
    expect(recordingPrisma.checkpointFirstAnswer!.createMany).toHaveBeenCalled();
  });

  it("chủ khoá / co-teacher (isOwnerOrAdmin) ⇒ vẫn chấm {correct}, không ghi", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue({
      ...gate,
      type: "VIDEO",
      isOwnerOrAdmin: true,
    } as never);
    prismaMock.question.findFirst.mockResolvedValue(checkpointQuestion);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();

    expect(body.data.correct).toBe(true);
    expect(recordingPrisma.enrollment!.findUnique).not.toHaveBeenCalled();
    expect(recordingPrisma.checkpointFirstAnswer!.createMany).not.toHaveBeenCalled();
  });

  it("admin ⇒ vẫn chấm, không ghi", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...gate, type: "VIDEO" } as never);
    prismaMock.question.findFirst.mockResolvedValue({ ...checkpointQuestion, atSeconds: 30 });
    recordingPrisma.enrollment!.findUnique.mockResolvedValue({ id: "enr1" });
    questionMock.findMany!.mockResolvedValue([
      { id: "que0", atSeconds: 10, sortOrder: 1 },
      { id: "que1", atSeconds: 30, sortOrder: 2 },
    ]);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();

    expect(body.data.correct).toBe(true);
    expect(recordingPrisma.checkpointFirstAnswer!.createMany).not.toHaveBeenCalled();
    expect(mockedReportError).not.toHaveBeenCalled();
  });

  it("teacher ⇒ không ghi", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...gate, type: "VIDEO" } as never);
    prismaMock.question.findFirst.mockResolvedValue({ ...checkpointQuestion, atSeconds: 30 });
    recordingPrisma.enrollment!.findUnique.mockResolvedValue({ id: "enr1" });
    questionMock.findMany!.mockResolvedValue([
      { id: "que0", atSeconds: 10, sortOrder: 1 },
      { id: "que1", atSeconds: 30, sortOrder: 2 },
    ]);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();

    expect(body.data.correct).toBe(true);
    expect(recordingPrisma.checkpointFirstAnswer!.createMany).not.toHaveBeenCalled();
    expect(mockedReportError).not.toHaveBeenCalled();
  });

  it("chưa ghi danh ⇒ không ghi, vẫn trả {correct}", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...gate, type: "VIDEO" } as never);
    prismaMock.question.findFirst.mockResolvedValue({ ...checkpointQuestion, atSeconds: 30 });
    recordingPrisma.enrollment!.findUnique.mockResolvedValue(null);
    questionMock.findMany!.mockResolvedValue([
      { id: "que0", atSeconds: 10, sortOrder: 1 },
      { id: "que1", atSeconds: 30, sortOrder: 2 },
    ]);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();

    expect(body.data.correct).toBe(true);
    expect(recordingPrisma.checkpointFirstAnswer!.createMany).not.toHaveBeenCalled();
    expect(mockedReportError).not.toHaveBeenCalled();
  });

  it("bài không phải VIDEO (AUDIO) ⇒ không ghi", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...gate, type: "AUDIO" } as never);
    prismaMock.question.findFirst.mockResolvedValue(checkpointQuestion);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();

    expect(body.data.correct).toBe(true);
    expect(recordingPrisma.enrollment!.findUnique).not.toHaveBeenCalled();
    expect(recordingPrisma.checkpointFirstAnswer!.createMany).not.toHaveBeenCalled();
  });

  it("createMany ném lỗi ⇒ vẫn 200 {correct}, reportError được gọi", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...gate, type: "VIDEO" } as never);
    prismaMock.question.findFirst.mockResolvedValue({ ...checkpointQuestion, atSeconds: 30 });
    recordingPrisma.enrollment!.findUnique.mockResolvedValue({ id: "enr1" });
    questionMock.findMany!.mockResolvedValue([
      { id: "que0", atSeconds: 10, sortOrder: 1 },
      { id: "que1", atSeconds: 30, sortOrder: 2 },
    ]);
    const dbError = new Error("db down");
    recordingPrisma.checkpointFirstAnswer!.createMany.mockRejectedValue(dbError);

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.correct).toBe(true);
    expect(mockedReportError).toHaveBeenCalledWith(dbError, {
      source: "api",
      level: "warn",
      route: "POST /api/lessons/[id]/quiz/check",
    });
  });

  it("phản hồi không bao giờ chứa đáp án", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-stu", role: "student" } as never);
    mockedGetLessonGate.mockResolvedValue({ ...gate, type: "VIDEO" } as never);
    prismaMock.question.findFirst.mockResolvedValue({ ...checkpointQuestion, atSeconds: 30 });

    const res = await POST(makeReq({ questionId: "que1", answers: ["o1"] }), params);
    const body = await res.json();

    expect(body.data).toEqual({ correct: true });
    expect(body.data).not.toHaveProperty("options");
    expect(body.data).not.toHaveProperty("isCorrect");
  });
});
