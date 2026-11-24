import type { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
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
  const requireAuth = vi.fn();
  const getAuthContext = vi.fn(async () => {
    try {
      const user = await requireAuth();
      return { user: user ?? null };
    } catch {
      return { user: null };
    }
  });
  return { AuthError, requireAuth, getAuthContext, assertLearner: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));
vi.mock("@/lib/cert-service", () => ({ checkAndIssueCert: vi.fn() }));
vi.mock("@/lib/class-roster", () => ({
  hasManagedMembership: vi.fn(),
  getManagedMemberIds: vi.fn(),
  getClassMemberIds: vi.fn(),
}));
vi.mock("@/lib/notifications", () => ({ createTransactionalNotification: vi.fn() }));
vi.mock("@/lib/submission-versions", () => ({
  preserveCurrentVersion: vi.fn(),
  recordSubmissionVersion: vi.fn(),
  mirrorGradeToLatestVersion: vi.fn(),
}));
vi.mock("@/utils/submission-content", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/submission-content")>();
  return {
    ...actual,
    readSubmissionContent: vi.fn(),
    writeSubmissionContent: vi.fn(),
    putSubmissionObject: vi.fn(),
    getSubmissionFileUrl: vi.fn(),
  };
});

import { GET, POST } from "./route";
import { AuthError, assertLearner, requireAuth } from "@/lib/auth";
import { getClassMemberIds, getManagedMemberIds, hasManagedMembership } from "@/lib/class-roster";
import { getLessonGate } from "@/lib/course-access";
import { checkAndIssueCert } from "@/lib/cert-service";
import { createTransactionalNotification } from "@/lib/notifications";
import { preserveCurrentVersion, recordSubmissionVersion } from "@/lib/submission-versions";
import {
  getSubmissionFileUrl,
  putSubmissionObject,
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
const mockedHasMembership = vi.mocked(hasManagedMembership);
const mockedManagedIds = vi.mocked(getManagedMemberIds);
const mockedClassMemberIds = vi.mocked(getClassMemberIds);
const mockedNotify = vi.mocked(createTransactionalNotification);
const mockedPreserve = vi.mocked(preserveCurrentVersion);
const mockedRecord = vi.mocked(recordSubmissionVersion);
const mockedPut = vi.mocked(putSubmissionObject);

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
    askRevisionReason: false,
    ...overrides,
  };
}

const textDoc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }],
};

/** A CHOICE question (D-420): single pick, "other" off, explanation box on. */
const choiceQ = {
  id: "q1",
  prompt: "Hà nên chọn cách nào?",
  inputKind: "CHOICE",
  maxPoints: 10,
  sample: "Cách 2",
  explanation: "Tăng dần an toàn hơn.",
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "Cách 1" },
      { id: "o2", text: "Cách 2" },
    ],
    allowOther: false,
    explainLabel: "Vì sao?",
  },
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRead.mockResolvedValue(null as never);
  mockedPreserve.mockResolvedValue(undefined);
  mockedRecord.mockResolvedValue({ versionNo: 1 });
  mockedPut.mockResolvedValue(undefined);
  // Default: managed-class member — preserves pre-Đ9 happy paths.
  mockedHasMembership.mockResolvedValue(true);
  mockedManagedIds.mockResolvedValue(["u1"]);
  mockedNotify.mockResolvedValue(undefined);
});

describe("GET /api/lessons/[id]/submissions", () => {
  it("không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    mockedGate.mockResolvedValue(gate({ canView: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body.data).toBeUndefined();
  });
  it("returns every submission to the teaching team", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    mockedManagedIds.mockResolvedValue(["u1"]);
    prismaMock.submission.findMany.mockResolvedValue([{ id: "s1" }]);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    expect(prismaMock.submission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { assignmentId: "a1", userId: { in: ["u1"] } },
      }),
    );
  });

  it("Đ9: teacher list empty when course has no MANAGED members", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    mockedManagedIds.mockResolvedValue([]);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.submissions).toEqual([]);
    expect(prismaMock.submission.findMany).not.toHaveBeenCalled();
  });

  it("Đ9: free learner GET has selfCheckOnly: true", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      role: "student",
      email: "s@x.com",
    } as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    mockedHasMembership.mockResolvedValue(false);
    prismaMock.submission.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.selfCheckOnly).toBe(true);
  });

  it("P3-2: học sinh thấy hạn của lớp, không phải hạn khoá", async () => {
    const classDate = new Date("2026-12-01T00:00:00.000Z");
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student", email: "s@x.com" } as never);
    mockedGate.mockResolvedValue(
      gate({
        lessonOverride: {
          windowSet: false,
          availableFrom: null,
          availableUntil: null,
          dueSet: true,
          dueAt: classDate,
          passwordSet: false,
          passwordHash: null,
        },
      }) as never,
    );
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ dueAt: new Date("2026-10-01T00:00:00.000Z") }),
    );
    prismaMock.submission.findUnique.mockResolvedValue(null);
    const body = await (await GET(makeReq(), params)).json();
    expect(body.data.assignment.dueAt).toBe(classDate.toISOString());
  });

  it("returns 404 when the lesson is not viewable", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedGate.mockResolvedValue(gate({ canView: false }) as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns 404 when the gate itself is null", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedGate.mockResolvedValue(null as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("lets the owner/admin view a locked module (not 403)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedGate.mockResolvedValue(gate({ lock: { locked: true }, isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findMany.mockResolvedValue([]);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
  });

  it("returns a null assignment (student role) when the lesson has no assignment", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toEqual({ role: "student", assignment: null });
  });

  it("maps an AuthError from requireAuth or unauthenticated with canView:false to its HTTP status", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    mockedGate.mockResolvedValue(gate({ canView: false }) as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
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
      attachments: [
        {
          key: "courses/c1/submissions/a1/u-student/files/1-essay.pdf",
          name: "essay.pdf",
          size: 10,
          mime: "application/pdf",
        },
      ],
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

  it("treats a non-array attachments value as no attachments", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue({
      id: "s1",
      status: "SUBMITTED",
      attachments: null,
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.submission.attachments).toEqual([]);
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

  it("T-12: a student gets the CHOICE config, context and hint — never the answer key", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ questions: [{ ...choiceQ, context: "Tình huống", hint: "Gợi ý" }] }),
    );
    prismaMock.submission.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    const q = (await res.json()).data.assignment.questions[0];
    expect(q.choice.options.map((o: { text: string }) => o.text)).toEqual(["Cách 1", "Cách 2"]);
    expect(q.context).toBe("Tình huống");
    expect(q.hint).toBe("Gợi ý");
    expect(q).not.toHaveProperty("sample");
    expect(q).not.toHaveProperty("explanation");
  });

  it.each([
    ["teacher-owner / co-teacher", { id: "u-teacher", role: "teacher" }],
    ["admin", { id: "u-admin", role: "admin" }],
  ])("T-12: the teaching team (%s) gets the full row, answer key included", async (_l, who) => {
    mockedRequireAuth.mockResolvedValue(who as never);
    // isOwnerOrAdmin is true for owner, ACCEPTED co-teacher and admin alike
    // (getCourseViewAccess in src/lib/course-access.ts).
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment({ questions: [choiceQ] }));
    prismaMock.submission.findMany.mockResolvedValue([]);

    const res = await GET(makeReq(), params);
    const q = (await res.json()).data.assignment.questions[0];
    expect(q.sample).toBe("Cách 2");
    expect(q.choice.options).toHaveLength(2);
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
    expect(body).toEqual({ success: true, data: { ok: true, selfCheckOnly: false } });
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

  const classDue = (dueAt: Date | null) => ({
    windowSet: false,
    availableFrom: null,
    availableUntil: null,
    dueSet: true,
    dueAt,
    passwordSet: false,
    passwordHash: null,
  });
  const armSubmit = (dueAt: Date, lessonOverride: unknown) => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate({ lessonOverride }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment({ dueAt, allowLate: false }));
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
  };

  it("P3-2: hạn theo khoá đã qua, không ghi đè ⇒ 403", async () => {
    armSubmit(new Date("2000-01-01"), null);
    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("The due date has passed");
  });

  it("P3-2: lớp gia hạn qua ngày mai ⇒ nộp được dù hạn khoá đã qua", async () => {
    armSubmit(new Date("2000-01-01"), classDue(new Date("2999-01-01")));
    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(201);
  });

  it("P3-2: lớp bỏ hạn ⇒ nộp được dù hạn khoá đã qua", async () => {
    armSubmit(new Date("2000-01-01"), classDue(null));
    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(201);
  });

  it("P3-2: lớp rút hạn về hôm qua ⇒ 403 dù hạn khoá còn mai", async () => {
    armSubmit(new Date("2999-01-01"), classDue(new Date("2000-01-01")));
    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("The due date has passed");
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
    mockedHasMembership.mockResolvedValue(true);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment({ submissionTypes: ["FILE"] }));
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const validKey = `courses/c1/submissions/a1/${student.id}/files/1-a.pdf`;
    const res = await POST(
      makeReq({
        content: textDoc, // ignored — TEXT not allowed
        attachments: [{ key: validKey, name: "a.pdf", size: 1, mime: "application/pdf" }],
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

  it("returns 404 when the lesson is not viewable", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate({ canView: false }) as never);

    const res = await POST(makeReq({ content: textDoc }), params);
    expect(res.status).toBe(404);
    expect(prismaMock.assignment.findUnique).not.toHaveBeenCalled();
  });

  it("allows the owner/admin to submit while the module is locked", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedGate.mockResolvedValue(gate({ lock: { locked: true }, isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(201);
  });

  it("allows a submission past the due date when late submissions are permitted", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ dueAt: new Date("2000-01-01"), allowLate: true }),
    );
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(201);
  });

  it("allows a submission before a future due date even when late is disallowed", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ dueAt: new Date("2999-01-01"), allowLate: false }),
    );
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(201);
  });

  it("allows resubmitting when the prior submission was RETURNED, not GRADED", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue({ status: "RETURNED" });
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(201);
  });

  it("treats a content doc with no content array as empty", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());

    const res = await POST(makeReq({ content: { type: "doc" }, attachments: [] }), params);
    expect(res.status).toBe(400);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("treats a content doc with an empty content array as empty", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());

    const res = await POST(
      makeReq({ content: { type: "doc", content: [] }, attachments: [] }),
      params,
    );
    expect(res.status).toBe(400);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("treats an empty paragraph node (no nested content, no text) as empty", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());

    const res = await POST(
      makeReq({ content: { type: "doc", content: [{ type: "paragraph" }] }, attachments: [] }),
      params,
    );
    expect(res.status).toBe(400);
  });

  it("treats a node with an empty nested content array as empty", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());

    const res = await POST(
      makeReq({
        content: { type: "doc", content: [{ type: "paragraph", content: [] }] },
        attachments: [],
      }),
      params,
    );
    expect(res.status).toBe(400);
  });

  it("treats whitespace-only text as empty", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());

    const res = await POST(
      makeReq({
        content: { type: "doc", content: [{ type: "text", text: "   " }] },
        attachments: [],
      }),
      params,
    );
    expect(res.status).toBe(400);
  });

  it("ignores submitted attachments when the assignment doesn't allow files", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment({ submissionTypes: ["TEXT"] }));
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(
      makeReq({
        content: textDoc,
        attachments: [{ key: "k1", name: "a.pdf", size: 1, mime: "application/pdf" }],
      }),
      params,
    );

    expect(res.status).toBe(201);
    expect(prismaMock.submission.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ attachments: Prisma.JsonNull }),
      }),
    );
  });

  it("accepts a top-level text node with real content", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});

    const res = await POST(
      makeReq({
        content: { type: "doc", content: [{ type: "text", text: "hello" }] },
        attachments: [],
      }),
      params,
    );
    expect(res.status).toBe(201);
  });

  it("Đ9: free learner text submit ⇒ 201, no teacher notification", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate({ ownerId: "own1" }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    mockedHasMembership.mockResolvedValue(false);

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body.data.selfCheckOnly).toBe(true);
    expect(mockedNotify).not.toHaveBeenCalled();
  });

  it("Đ9: free learner with attachments ⇒ 403 FREE_LEARNER_NO_ATTACHMENTS", async () => {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    mockedHasMembership.mockResolvedValue(false);

    const res = await POST(
      makeReq({
        content: textDoc,
        attachments: [{ key: "k1", name: "a.pdf", size: 1, mime: "application/pdf" }],
      }),
      params,
    );
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.error).toBe("FREE_LEARNER_NO_ATTACHMENTS");
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("Đ9: managed member with attachments ⇒ 201 + notifies teachers", async () => {
    mockedRequireAuth.mockResolvedValue({ ...student, email: "s@x.com" } as never);
    mockedGate.mockResolvedValue(gate({ ownerId: "own1" }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
    prismaMock.lesson.findUnique.mockResolvedValue({ title: "Bài 1" });
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    mockedHasMembership.mockResolvedValue(true);

    const validKey = `courses/c1/submissions/a1/${student.id}/files/1-a.pdf`;
    const res = await POST(
      makeReq({
        content: textDoc,
        attachments: [{ key: validKey, name: "a.pdf", size: 1, mime: "application/pdf" }],
      }),
      params,
    );
    expect(res.status).toBe(201);
    expect(mockedNotify).toHaveBeenCalled();
  });

  it("rejects an attachment with an invalid R2 key (arbitrary path / cross-course)", async () => {
    mockedRequireAuth.mockResolvedValue({ ...student, email: "s@x.com" } as never);
    mockedGate.mockResolvedValue(gate({ ownerId: "own1" }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    mockedHasMembership.mockResolvedValue(true);

    const res = await POST(
      makeReq({
        content: textDoc,
        attachments: [
          {
            key: "courses/c2/lessons/leak.json",
            name: "leak.json",
            size: 1,
            mime: "application/json",
          },
        ],
      }),
      params,
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("Invalid attachment key");
  });

  describe("CHOICE questions (D-420)", () => {
    function arm(over: Record<string, unknown> = {}) {
      mockedRequireAuth.mockResolvedValue(student as never);
      mockedGate.mockResolvedValue(gate() as never);
      prismaMock.assignment.findUnique.mockResolvedValue(
        assignment({ submissionTypes: ["TEXT"], questions: [choiceQ], ...over }),
      );
      prismaMock.submission.findUnique.mockResolvedValue(null);
      prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
      prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
      prismaMock.lessonProgress.upsert.mockResolvedValue({});
    }

    it("T-14: a pick with no written reason is accepted and stored as-is", async () => {
      arm();
      const res = await POST(makeReq({ answers: { q1: { selected: ["o2"] } } }), params);
      expect(res.status).toBe(201);
      expect(mockedWrite).toHaveBeenCalledWith("c1", "a1", "u-student", {
        answers: { q1: { selected: ["o2"] } },
      });
    });

    it("T-15: two picks on a single-choice question ⇒ 400, nothing written", async () => {
      arm();
      const res = await POST(makeReq({ answers: { q1: { selected: ["o1", "o2"] } } }), params);
      expect(res.status).toBe(400);
      expect(mockedWrite).not.toHaveBeenCalled();
    });

    it("review #5: the refusal names the question (field) and carries a translatable code", async () => {
      arm();
      const res = await POST(makeReq({ answers: { q1: { selected: ["o1", "o2"] } } }), params);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        success: false,
        error: "ASSIGNMENT_ANSWER_INVALID",
        field: "answers.q1",
      });
    });

    it("T-15: `selected` that is not an array ⇒ 400", async () => {
      arm();
      const res = await POST(makeReq({ answers: { q1: { selected: "o1" } } }), params);
      expect(res.status).toBe(400);
    });

    it("T-15: unknown ids and disallowed parts are dropped before writing", async () => {
      arm();
      const res = await POST(
        makeReq({
          answers: { q1: { selected: ["ghost", "o1"], other: "not allowed", text: "Vì an toàn" } },
        }),
        params,
      );
      expect(res.status).toBe(201);
      expect(mockedWrite).toHaveBeenCalledWith("c1", "a1", "u-student", {
        answers: { q1: { selected: ["o1"], text: "Vì an toàn" } },
      });
    });

    it("T-15: an answer that cleans down to nothing counts as an empty submission (400)", async () => {
      arm();
      const res = await POST(makeReq({ answers: { q1: { selected: ["ghost"] } } }), params);
      expect(res.status).toBe(400);
      expect(mockedWrite).not.toHaveBeenCalled();
    });

    it("T-16: a free learner (no MANAGED class) can submit a CHOICE answer", async () => {
      arm();
      mockedHasMembership.mockResolvedValue(false);
      const res = await POST(makeReq({ answers: { q1: { selected: ["o2"] } } }), params);
      const body = await res.json();
      expect(res.status).toBe(201);
      expect(body.data.selfCheckOnly).toBe(true);
    });

    it("T-17: a teacher is still refused by assertLearner", async () => {
      mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
      mockedAssertLearner.mockImplementationOnce(() => {
        throw new AuthError(403, "Teachers cannot participate in courses as learners");
      });
      const res = await POST(makeReq({ answers: { q1: { selected: ["o2"] } } }), params);
      expect(res.status).toBe(403);
      expect(mockedWrite).not.toHaveBeenCalled();
    });
  });
});

describe("GET /api/lessons/[id]/submissions — lọc bài nộp theo lớp", () => {
  /** Request có `nextUrl.searchParams` như NextRequest thật. */
  function classReq(search: string): NextRequest {
    return {
      headers: new Headers(),
      nextUrl: { searchParams: new URLSearchParams(search) },
    } as unknown as NextRequest;
  }

  const teacher = { id: "u-teacher", role: "teacher" };

  it("giáo viên lọc theo lớp ⇒ chỉ bài nộp của thành viên lớp", async () => {
    mockedRequireAuth.mockResolvedValue(teacher as never);
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.class.findFirst.mockResolvedValue({ id: "k1" });
    mockedManagedIds.mockResolvedValue(["u1", "u2"]);
    mockedClassMemberIds.mockResolvedValue(["u2", "u3"]);
    prismaMock.submission.findMany.mockResolvedValue([]);

    const res = await GET(classReq("class=k1"), params);

    expect(res.status).toBe(200);
    expect(prismaMock.class.findFirst).toHaveBeenCalledWith({
      where: { id: "k1", courseId: "c1" },
      select: { id: true },
    });
    expect(prismaMock.submission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { assignmentId: "a1", userId: { in: ["u2"] } },
      }),
    );
  });

  it("lớp không thuộc khoá ⇒ 404 và không truy vấn bài nộp", async () => {
    mockedRequireAuth.mockResolvedValue(teacher as never);
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.class.findFirst.mockResolvedValue(null);

    const res = await GET(classReq("class=kX"), params);

    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe("Class not found");
    expect(prismaMock.submission.findMany).not.toHaveBeenCalled();
  });

  it("không có tham số class ⇒ giữ nguyên danh sách như trước", async () => {
    mockedRequireAuth.mockResolvedValue(teacher as never);
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    mockedManagedIds.mockResolvedValue(["u1", "u2"]);
    prismaMock.submission.findMany.mockResolvedValue([]);

    const res = await GET(classReq(""), params);

    expect(res.status).toBe(200);
    expect(prismaMock.class.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.submission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { assignmentId: "a1", userId: { in: ["u1", "u2"] } },
      }),
    );
  });

  it("học viên gửi ?class=k1 ⇒ bỏ qua class, không tra lớp", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment());
    prismaMock.submission.findUnique.mockResolvedValue(null);

    const res = await GET(classReq("class=k1"), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.role).toBe("student");
    expect(body.data.submission).toBeNull();
    expect(prismaMock.class.findFirst).not.toHaveBeenCalled();
  });
});

// spec 2026-11-24 §6.3 — mỗi lần nộp là một bản riêng, body ở khoá bất biến.
describe("POST /api/lessons/[id]/submissions — lịch sử bản nộp", () => {
  const student = { id: "u-student", role: "student" };

  /** Dựng sẵn một lần nộp; `existing` = dòng Submission đang có (null = lần đầu). */
  function arm(over: Record<string, unknown> = {}, existing: unknown = null) {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment(over));
    prismaMock.submission.findUnique.mockResolvedValue(existing as never);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
  }

  it("nộp lần 1 ⇒ preserve trước khi ghi khoá cũ, object bản mới + contentKey bản mới", async () => {
    arm();
    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(201);

    expect(mockedPreserve).toHaveBeenCalledWith({
      courseId: "c1",
      assignmentId: "a1",
      userId: "u-student",
    });
    // Bảo toàn bản cũ phải xảy ra TRƯỚC khi khoá legacy bị ghi đè.
    expect(mockedPreserve.mock.invocationCallOrder[0]).toBeLessThan(
      mockedWrite.mock.invocationCallOrder[0],
    );

    const [versionKey, versionBody] = mockedPut.mock.calls[0];
    expect(versionKey).toMatch(
      /^courses\/c1\/submissions\/a1\/u-student\/versions\/[0-9a-f-]+\.json$/,
    );
    expect(versionBody).toEqual(textDoc);
    expect(mockedRecord).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ contentKey: versionKey, revisionReason: null }),
    );
  });

  it("nộp chỉ tệp ⇒ contentKey null, không ghi object bản", async () => {
    arm({ submissionTypes: ["FILE"] });
    const validKey = `courses/c1/submissions/a1/${student.id}/files/1-a.pdf`;
    const res = await POST(
      makeReq({
        content: textDoc,
        attachments: [{ key: validKey, name: "a.pdf", size: 1, mime: "application/pdf" }],
      }),
      params,
    );
    expect(res.status).toBe(201);
    expect(mockedPut).not.toHaveBeenCalled();
    expect(mockedRecord).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ contentKey: null }),
    );
  });

  it("revisionReason bị bỏ khi askRevisionReason=false", async () => {
    arm({ askRevisionReason: false }, { id: "s1", status: "RETURNED" });
    await POST(makeReq({ content: textDoc, attachments: [], revisionReason: "Sửa lại" }), params);
    expect(mockedRecord).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ revisionReason: null }),
    );
  });

  it("revisionReason bị bỏ ở lần nộp đầu", async () => {
    arm({ askRevisionReason: true }, null);
    await POST(makeReq({ content: textDoc, attachments: [], revisionReason: "Sửa lại" }), params);
    expect(mockedRecord).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ revisionReason: null }),
    );
  });

  it("revisionReason trim + rỗng ⇒ null", async () => {
    arm({ askRevisionReason: true }, { id: "s1", status: "RETURNED" });
    await POST(makeReq({ content: textDoc, attachments: [], revisionReason: "   " }), params);
    expect(mockedRecord).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ revisionReason: null }),
    );
  });

  it("revisionReason được lưu khi bật và đã có bài", async () => {
    arm({ askRevisionReason: true }, { id: "s1", status: "RETURNED" });
    await POST(
      makeReq({ content: textDoc, attachments: [], revisionReason: "  Sửa phần kết  " }),
      params,
    );
    expect(mockedRecord).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ revisionReason: "Sửa phần kết" }),
    );
  });

  it("revisionReason 2001 ký tự ⇒ 400", async () => {
    arm({ askRevisionReason: true }, { id: "s1", status: "RETURNED" });
    const res = await POST(
      makeReq({ content: textDoc, attachments: [], revisionReason: "a".repeat(2001) }),
      params,
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(typeof body.fields.revisionReason).toBe("string");
    expect(body.fields.revisionReason.length).toBeGreaterThan(0);
  });

  it("GRADED ⇒ 409 và không preserve / không tạo bản", async () => {
    arm({}, { id: "s1", status: "GRADED" });
    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(409);
    expect(mockedPreserve).not.toHaveBeenCalled();
    expect(mockedRecord).not.toHaveBeenCalled();
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("P2002 lần đầu ⇒ thử lại transaction một lần rồi thành công", async () => {
    arm();
    const conflict = new Prisma.PrismaClientKnownRequestError("duplicate", {
      code: "P2002",
      clientVersion: "test",
      meta: { target: ["submissionId", "versionNo"] },
    });
    mockedRecord.mockRejectedValueOnce(conflict).mockResolvedValueOnce({ versionNo: 2 });

    const res = await POST(makeReq({ content: textDoc, attachments: [] }), params);
    expect(res.status).toBe(201);
    expect(mockedRecord).toHaveBeenCalledTimes(2);
    expect(prismaMock.submission.upsert).toHaveBeenCalledTimes(2);
  });
});

// spec 2026-11-24 §6.3 — player cần biết giáo viên có hỏi lý do và đã nộp mấy bản.
describe("GET /api/lessons/[id]/submissions — cờ hỏi lý do + số bản", () => {
  it("GET trả askRevisionReason và versionCount", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(assignment({ askRevisionReason: true }));
    prismaMock.submission.findUnique.mockResolvedValue({
      id: "s1",
      status: "SUBMITTED",
      attachments: [],
    });
    prismaMock.submissionVersion.count.mockResolvedValue(3);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.assignment.askRevisionReason).toBe(true);
    expect(body.data.versionCount).toBe(3);
    expect(prismaMock.submissionVersion.count).toHaveBeenCalledWith({
      where: { submissionId: "s1" },
    });
  });
});
