import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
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

vi.mock("@/utils/submission-content", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/submission-content")>();
  return {
    ...actual,
    readSubmissionContent: vi.fn(),
    getSubmissionFileUrl: vi.fn(),
  };
});

vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/submission-versions", () => ({ mirrorGradeToLatestVersion: vi.fn() }));

import { GET, PATCH } from "./route";
import { AuthError, isCourseTeacher, requireAuth, requirePermission } from "@/lib/auth";
import { getSubmissionFileUrl, readSubmissionContent } from "@/utils/submission-content";
import { createTransactionalNotification } from "@/lib/notifications";
import { mirrorGradeToLatestVersion } from "@/lib/submission-versions";
import { rubricSchema } from "@/lib/validation";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);
const mockedReadContent = vi.mocked(readSubmissionContent);
const mockedFileUrl = vi.mocked(getSubmissionFileUrl);
const mockedNotify = vi.mocked(createTransactionalNotification);
const mockedMirror = vi.mocked(mirrorGradeToLatestVersion);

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

  it("lets an admin view any submission without checking isCourseTeacher", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);
    prismaMock.submission.findUnique.mockResolvedValue(submission());

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("lets a course teacher/co-teacher view another student's submission", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-coteacher", role: "teacher" } as never);
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedIsCourseTeacher.mockResolvedValue(true);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
  });

  it("resolves presigned URLs for valid attachments and null for invalid keys", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    const validKey = "courses/c1/submissions/a1/u-student/files/1-a.pdf";
    const invalidKey = "courses/other/lessons/secret.json";
    prismaMock.submission.findUnique.mockResolvedValue(
      submission({
        attachments: [
          { key: validKey, name: "a.pdf", size: 1, mime: "application/pdf" },
          { key: invalidKey, name: "secret.json", size: 1, mime: "application/json" },
        ],
      }),
    );
    mockedFileUrl.mockResolvedValue("https://r2/signed" as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.attachments[0].url).toBe("https://r2/signed");
    expect(body.data.attachments[1].url).toBeNull();
    expect(mockedFileUrl).toHaveBeenCalledTimes(1);
    expect(mockedFileUrl).toHaveBeenCalledWith(validKey, "a.pdf");
  });

  it("maps an AuthError from requireAuth to its HTTP status", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
  });

  it("treats a non-array attachments value as no attachments", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    prismaMock.submission.findUnique.mockResolvedValue(submission({ attachments: null }));

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.attachments).toEqual([]);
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
      submission({
        assignment: {
          ...submission().assignment,
          rubric: { criteria: [{ title: "A", maxPoints: 80 }] },
        },
      }),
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

  it("returns 404 when the submission is missing", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(null);

    const res = await PATCH(makeReq({ grade: 10, status: "GRADED" }), params);
    expect(res.status).toBe(404);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
  });

  it("accepts rubric scores that sum to the grade", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(
      submission({
        assignment: {
          ...submission().assignment,
          rubric: { criteria: [{ title: "A", maxPoints: 80 }] },
        },
      }),
    );
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: 80 });

    const res = await PATCH(
      makeReq({ grade: 80, status: "GRADED", rubricScores: [{ title: "A", score: 80 }] }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.submission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ rubricScores: [{ title: "A", score: 80 }] }),
      }),
    );
  });

  it("notifies with the 'needs revision' copy when status is RETURNED", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: 40, status: "RETURNED" });

    const res = await PATCH(makeReq({ grade: 40, status: "RETURNED" }), params);
    expect(res.status).toBe(200);
    expect(mockedNotify).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Bài của bạn cần chỉnh sửa" }),
    );
  });

  it("falls back gradedById/createdBy to null when the permission context has no user", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedRequirePermission.mockResolvedValue({ user: undefined } as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: 80 });

    const res = await PATCH(makeReq({ grade: 80, status: "GRADED" }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.submission.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ gradedById: null }) }),
    );
    expect(mockedNotify).toHaveBeenCalledWith(expect.objectContaining({ createdBy: null }));
  });
});

describe("PATCH /api/submissions/[id] — rubric criterion validation (D-439)", () => {
  const ctx = { user: { id: "u-teacher", role: "teacher" } };

  /** maxPoints 10, two criteria worth 5 each, no per-question scores. */
  function rubricSubmission() {
    return submission({
      assignment: {
        ...submission().assignment,
        maxPoints: 10,
        rubric: {
          criteria: [
            { title: "Ý", maxPoints: 5 },
            { title: "Lời", maxPoints: 5 },
          ],
        },
        questions: null,
      },
    });
  }

  it("rejects a criterion score above that criterion's maxPoints (400)", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(rubricSubmission());
    mockedRequirePermission.mockResolvedValue(ctx as never);

    const res = await PATCH(
      makeReq({ grade: 9, status: "GRADED", rubricScores: [{ title: "Ý", score: 9 }] }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toBe("errors.rubric.scoreTooHigh");
    expect(body.field).toBe("rubricScores.0");
    expect(prismaMock.submission.update).not.toHaveBeenCalled();
  });

  it("rejects a score for a criterion that is not in the rubric (400)", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(rubricSubmission());
    mockedRequirePermission.mockResolvedValue(ctx as never);

    const res = await PATCH(
      makeReq({
        grade: 3,
        status: "GRADED",
        rubricScores: [
          { title: "Ý", score: 1 },
          { title: "Lạ", score: 2 },
        ],
      }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("errors.rubric.unknownCriterion");
    expect(body.field).toBe("rubricScores.1");
    expect(prismaMock.submission.update).not.toHaveBeenCalled();
  });

  it("rejects duplicate criterion titles in rubricScores (400)", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(rubricSubmission());
    mockedRequirePermission.mockResolvedValue(ctx as never);

    const res = await PATCH(
      makeReq({
        grade: 4,
        status: "GRADED",
        rubricScores: [
          { title: "Ý", score: 2 },
          { title: "Ý", score: 2 },
        ],
      }),
      params,
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error).toBe("errors.rubric.duplicateCriterion");
    expect(body.field).toBe("rubricScores.1");
    expect(prismaMock.submission.update).not.toHaveBeenCalled();
  });

  it("trims criterion titles before matching", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(rubricSubmission());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: 8 });

    const res = await PATCH(
      makeReq({
        grade: 8,
        status: "GRADED",
        rubricScores: [
          { title: " Ý ", score: 4 },
          { title: "Lời", score: 4 },
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.submission.update).toHaveBeenCalled();
  });

  it("accepts a score exactly at the criterion's maxPoints", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(rubricSubmission());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: 10 });

    const res = await PATCH(
      makeReq({
        grade: 10,
        status: "GRADED",
        rubricScores: [
          { title: "Ý", score: 5 },
          { title: "Lời", score: 5 },
        ],
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.submission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          rubricScores: [
            { title: "Ý", score: 5 },
            { title: "Lời", score: 5 },
          ],
        }),
      }),
    );
  });
});

describe("rubricSchema", () => {
  it("rejects duplicate criterion titles after trim", () => {
    const result = rubricSchema.safeParse({
      criteria: [
        { title: "Ý", maxPoints: 5 },
        { title: " Ý ", maxPoints: 5 },
      ],
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe("errors.rubric.duplicateCriterion");
      expect(result.error.issues[0].path).toEqual(["criteria", 1, "title"]);
    }
  });
});

// spec 2026-11-24 §6.3 — điểm/trả bài cũng phải ghi lên bản mới nhất.
describe("PATCH /api/submissions/[id] — nhân bản điểm lên bản mới nhất", () => {
  const ctx = { user: { id: "u-teacher", role: "teacher" } };

  it("chấm ghi điểm/góp ý lên bản mới nhất", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: 80 });

    const res = await PATCH(makeReq({ grade: 80, status: "GRADED" }), params);

    expect(res.status).toBe(200);
    expect(mockedMirror).toHaveBeenCalledWith(
      expect.anything(),
      "sub1",
      expect.objectContaining({ grade: 80, feedback: null, gradedById: "u-teacher" }),
    );
  });

  it("trả lại (RETURNED) cũng ghi lên bản mới nhất (grade: null)", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: null, status: "RETURNED" });

    const res = await PATCH(makeReq({ grade: 40, status: "RETURNED" }), params);

    expect(res.status).toBe(200);
    expect(mockedMirror).toHaveBeenCalledWith(
      expect.anything(),
      "sub1",
      expect.objectContaining({ grade: null, gradedById: "u-teacher" }),
    );
  });

  it("RETURNED stores grade: null and rubricScores: JsonNull even when grade and rubricScores are sent", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(
      submission({
        assignment: {
          ...submission().assignment,
          maxPoints: 10,
          rubric: { criteria: [{ title: "Ý", maxPoints: 10 }] },
        },
      }),
    );
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: null, status: "RETURNED" });

    const res = await PATCH(
      makeReq({
        grade: 7,
        rubricScores: [{ title: "Ý", score: 7 }],
        feedback: "Revise",
        status: "RETURNED",
      }),
      params,
    );

    expect(res.status).toBe(200);
    expect(prismaMock.submission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          grade: null,
          feedback: "Revise",
          status: "RETURNED",
        }),
      }),
    );
    const updateData = prismaMock.submission.update.mock.calls[0][0].data;
    expect(updateData.rubricScores).toBe(Prisma.JsonNull);
    expect(mockedMirror).toHaveBeenCalledWith(
      expect.anything(),
      "sub1",
      expect.objectContaining({ grade: null, feedback: "Revise" }),
    );
  });

  it("RETURNED ignores a grade above maxPoints and returns 200", async () => {
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedRequirePermission.mockResolvedValue(ctx as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: null, status: "RETURNED" });

    const res = await PATCH(makeReq({ grade: 999, status: "RETURNED" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.submission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ grade: null, status: "RETURNED" }),
      }),
    );
  });

  it.each([
    { label: "co-teacher", user: { id: "u-co", role: "teacher" } },
    { label: "admin", user: { id: "u-admin", role: "admin" } },
  ])("RETURNED works the same for $label", async ({ user }) => {
    prismaMock.submission.findUnique.mockResolvedValue(submission());
    mockedRequirePermission.mockResolvedValue({ user } as never);
    prismaMock.submission.update.mockResolvedValue({ id: "sub1", grade: null, status: "RETURNED" });

    const res = await PATCH(makeReq({ status: "RETURNED", feedback: "Please fix" }), params);
    expect(res.status).toBe(200);
    expect(prismaMock.submission.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ grade: null, gradedById: user.id, status: "RETURNED" }),
      }),
    );
  });
});
