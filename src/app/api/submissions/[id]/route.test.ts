import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for GET|PATCH /api/submissions/[id] — student review + teacher grading.
 * Mocks prisma + auth + the R2 submission-content helpers + notifications.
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
  return { AuthError, requireAuth: vi.fn(), requirePermission: vi.fn(), isCourseTeacher: vi.fn() };
});

vi.mock("@/utils/submission-content", () => ({
  readSubmissionContent: vi.fn(),
  getSubmissionFileUrl: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));

import { GET, PATCH } from "./route";
import { AuthError, isCourseTeacher, requireAuth, requirePermission } from "@/lib/auth";
import { getSubmissionFileUrl, readSubmissionContent } from "@/utils/submission-content";
import { createTransactionalNotification } from "@/lib/notifications";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);
const mockedReadContent = vi.mocked(readSubmissionContent);
const mockedFileUrl = vi.mocked(getSubmissionFileUrl);
const mockedNotify = vi.mocked(createTransactionalNotification);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "sub1" }) };

/** A submission row with the nested assignment/lesson/course context. */
function submission(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub1",
    userId: "u-student",
    attachments: [],
    assignment: {
      id: "a1",
      maxPoints: 100,
      rubric: null,
      lesson: {
        id: "l1",
        title: "Bài 1",
        module: { courseId: "c1", course: { ownerId: "u-teacher", slug: "khoa-a" } },
      },
    },
    ...overrides,
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedReadContent.mockResolvedValue(null as never);
  mockedFileUrl.mockResolvedValue("https://r2/file" as never);
});

describe("GET /api/submissions/[id]", () => {
  it("returns the submission to its owner student", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    prismaMock.submission.findUnique.mockResolvedValue(submission());

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe("sub1");
  });

  it("forbids a different student viewing another's submission (403)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-other", role: "student" } as never);
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedIsCourseTeacher.mockResolvedValue(false);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("returns 404 when the submission is missing", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    prismaMock.submission.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/submissions/[id]", () => {
  const ctx = { user: { id: "u-teacher", role: "teacher" } };

  it("grades the submission and notifies the student", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: 80 });

    const res = await PATCH(makeReq({ grade: 80, status: "GRADED" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.grade).toBe(80);
    expect(prismaMock.submission.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ grade: 80, status: "GRADED" }) }),
    );
    expect(mockedNotify).toHaveBeenCalledOnce();
  });

  it("rejects a grade above maxPoints (400)", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedRequirePermission.mockResolvedValue(ctx as never);

    const res = await PATCH(makeReq({ grade: 150, status: "GRADED" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.submission.update).not.toHaveBeenCalled();
  });

  it("requires rubric scores to sum to the grade (400)", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(
      submission({ assignment: { ...submission().assignment, rubric: [{ title: "A" }] } }),
    );
    mockedRequirePermission.mockResolvedValue(ctx as never);

    const res = await PATCH(
      makeReq({ grade: 80, status: "GRADED", rubricScores: [{ title: "A", score: 50 }] }),
      params,
    );
    expect(res.status).toBe(400);
    expect(prismaMock.submission.update).not.toHaveBeenCalled();
  });

  it("maps a 403 from requirePermission", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PATCH(makeReq({ grade: 10, status: "GRADED" }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.submission.update).not.toHaveBeenCalled();
  });
});
