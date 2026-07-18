import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for GET|POST /api/lessons/[id]/submissions — teacher list / student
 * submit+resubmit. Mocks prisma, auth, the lesson gate, the R2 submission-content
 * helpers, and the cert-issue side-effect. The `$transaction` mock runs the
 * callback with the prisma mock (see test/prisma-mock.ts).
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
  return { AuthError, requireAuth: vi.fn(), assertLearner: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));
vi.mock("@/lib/cert-service", () => ({ checkAndIssueCert: vi.fn() }));
vi.mock("@/utils/submission-content", () => ({
  readSubmissionContent: vi.fn(),
  writeSubmissionContent: vi.fn(),
  getSubmissionFileUrl: vi.fn(),
}));

import { GET, POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { checkAndIssueCert } from "@/lib/cert-service";
import {
  getSubmissionFileUrl,
  readSubmissionContent,
  writeSubmissionContent,
} from "@/utils/submission-content";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGate = vi.mocked(getLessonGate);
const mockedCert = vi.mocked(checkAndIssueCert);
const mockedRead = vi.mocked(readSubmissionContent);
const mockedWrite = vi.mocked(writeSubmissionContent);
const mockedFileUrl = vi.mocked(getSubmissionFileUrl);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "l1" }) };

function gate(overrides: Record<string, unknown> = {}) {
  return {
    canView: true,
    lock: { locked: false },
    isOwnerOrAdmin: false,
    courseId: "c1",
    type: "ASSIGNMENT",
    ...overrides,
  };
}

/** A minimal assignment row matching what the handler reads. */
function assignment(overrides: Record<string, unknown> = {}) {
  return {
    id: "a1",
    dueAt: null,
    allowLate: true,
    submissionTypes: ["TEXT", "FILE"],
    maxFiles: 3,
    ...overrides,
  };
}

const textDoc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }],
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRead.mockResolvedValue(null as never);
});

describe("GET /api/lessons/[id]/submissions", () => {
  it("returns every submission to the teaching team", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findMany.mockResolvedValue([{ id: "s1" }]);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.role).toBe("teacher");
    expect(body.data.submissions).toEqual([{ id: "s1" }]);
  });

  it("returns 404 when the lesson is not viewable", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedGate.mockResolvedValue(gate({ canView: false }) as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("403 when the module is locked for a learner", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedGate.mockResolvedValue(gate({ lock: { locked: true } }) as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("returns a null assignment (teacher role) when the lesson has no assignment", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ role: "teacher", assignment: null });
  });

  it("returns the student's own submission with R2 content + presigned attachment URLs", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue({
      id: "s1",
      status: "SUBMITTED",
      attachments: [{ key: "k1", name: "essay.pdf", size: 10, mime: "application/pdf" }],
    });
    mockedRead.mockResolvedValue(textDoc as never);
    mockedFileUrl.mockResolvedValue("https://r2/signed" as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.role).toBe("student");
    expect(body.data.submission.content).toEqual(textDoc);
    expect(body.data.submission.attachments[0].url).toBe("https://r2/signed");
  });

  it("returns submission:null when the student has not submitted", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.submission).toBeNull();
    expect(mockedRead).not.toHaveBeenCalled();
  });
});

describe("POST /api/lessons/[id]/submissions", () => {
  const student = { id: "u-student", role: "student" };

  it("submits text, writes R2, completes the lesson, returns 201", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue(null); // no prior submission
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body).toEqual({ success: true, data: { ok: true } });
    expect(mockedWrite).toHaveBeenCalledOnce();
    expect(prismaMock.submission.upsert).toHaveBeenCalledOnce();
    expect(prismaMock.lessonProgress.upsert).toHaveBeenCalledOnce();
    expect(mockedCert).toHaveBeenCalledWith("u-student", "c1");
  });

  it("blocks a teacher via assertLearner (403)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedAssertLearner.mockImplementationOnce(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });

    const res = await POST(makeReq({ content: textDoc }), params);
    expect(res.status).toBe(403);
    expect(mockedGate).not.toHaveBeenCalled();
  });

  it("rejects an empty submission with no text and no files (400)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());

    const res = await POST(makeReq({ content: null, attachments: [] }), params);
    expect(res.status).toBe(400);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("rejects a late submission when late is disallowed (403)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ dueAt: new Date("2000-01-01"), allowLate: false }),
    );

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(403);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("rejects resubmitting an already-GRADED submission (409)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue({ status: "GRADED" });

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(409);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("returns 404 when the module is locked for a learner", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate({ lock: { locked: true }, isOwnerOrAdmin: false }) as never);

    const res = await POST(makeReq({ content: textDoc }), params);
    expect(res.status).toBe(403);
  });

  it("404 when the lesson has no assignment", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ content: textDoc }), params);
    expect(res.status).toBe(404);
  });

  it("rejects more attachments than maxFiles (400)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment({ maxFiles: 1 }));

    const res = await POST(
      makeReq({
        content: null,
        attachments: [
          { key: "k1", name: "a.pdf", size: 1, mime: "application/pdf" },
          { key: "k2", name: "b.pdf", size: 1, mime: "application/pdf" },
        ],
      }),
      params,
    );
    expect(res.status).toBe(400);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("accepts a file-only submission when text is not allowed", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment({ submissionTypes: ["FILE"] }));
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(
      makeReq({
        content: textDoc, // ignored — TEXT not allowed
        attachments: [{ key: "k1", name: "a.pdf", size: 1, mime: "application/pdf" }],
      }),
      params,
    );
    expect(res.status).toBe(201);
    // text disallowed → R2 body written as null
    expect(mockedWrite).toHaveBeenCalledWith("c1", "a1", "u-student", null);
  });

  it("403 when the learner is not enrolled (count 0)", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 0 });

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.error).toMatch(/Enroll/);
    expect(mockedCert).not.toHaveBeenCalled();
  });
});
