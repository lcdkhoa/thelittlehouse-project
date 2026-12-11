import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/lessons/[id]/submissions/upload — one authenticated R2
 * attachment upload with a server-side mime allowlist + size cap. Mocks prisma,
 * auth (incl. assertLearner), the lesson gate, rate limiting, the class roster,
 * and the R2 upload helper; drives a fake FormData carrying a Node `File`.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: number,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  function assertLearner(user: { role: string }) {
    // Teachers author, they don't learn (D-150) — admins pass.
    if (user.role === "teacher") throw new AuthError(403, "Teachers cannot submit");
  }
  return { AuthError, assertLearner: vi.fn(assertLearner), requireAuth: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));
vi.mock("@/lib/class-roster", () => ({ hasManagedMembership: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {
    constructor(message = "Too many requests") {
      super(message);
      this.name = "RateLimitError";
    }
  }
  return { RateLimitError, enforceRateLimit: vi.fn() };
});
vi.mock("@/utils/submission-content", () => ({
  submissionFileKey: vi.fn(() => "courses/c1/a1/u1/file.pdf"),
  uploadSubmissionFile: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { hasManagedMembership } from "@/lib/class-roster";
import { getLessonGate } from "@/lib/course-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { uploadSubmissionFile } from "@/utils/submission-content";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGate = vi.mocked(getLessonGate);
const mockedUpload = vi.mocked(uploadSubmissionFile);
const mockedHasManagedMembership = vi.mocked(hasManagedMembership);
const mockedRateLimit = vi.mocked(enforceRateLimit);

function makeReq(file: File | null): NextRequest {
  const fd = new FormData();
  if (file) fd.set("file", file);
  return { headers: new Headers(), formData: async () => fd } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "l1" }) };

function gate(overrides: Record<string, unknown> = {}) {
  return {
    canView: true,
    lock: { locked: false },
    isOwnerOrAdmin: false,
    courseId: "c1",
    ...overrides,
  };
}
function assignment(overrides: Record<string, unknown> = {}) {
  return { id: "a1", submissionTypes: ["FILE"], maxFileSizeMB: 5, ...overrides };
}
function pdf(bytes = 10): File {
  return new File([new Uint8Array(bytes)], "essay.pdf", { type: "application/pdf" });
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
  mockedGate.mockResolvedValue(gate() as never);
  prismaMock.assignment.findUnique.mockResolvedValue(assignment());
  prismaMock.enrollment.findUnique.mockResolvedValue({ id: "e1" });
  mockedHasManagedMembership.mockResolvedValue(true);
  mockedRateLimit.mockResolvedValue(undefined);
});

describe("POST /api/lessons/[id]/submissions/upload", () => {
  it("uploads an allowed file and returns its descriptor", async () => {
    const res = await POST(makeReq(pdf()), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ key: "courses/c1/a1/u1/file.pdf", mime: "application/pdf" });
    expect(mockedUpload).toHaveBeenCalledOnce();
  });

  it("rejects a disallowed mime (400)", async () => {
    const bad = new File([new Uint8Array(4)], "x.exe", { type: "application/x-msdownload" });
    const res = await POST(makeReq(bad), params);
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("rejects a file over the assignment size cap (400)", async () => {
    const res = await POST(makeReq(pdf(5 * 1024 * 1024 + 1)), params);
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("returns 400 when the assignment does not accept files", async () => {
    prismaMock.assignment.findUnique.mockResolvedValue(assignment({ submissionTypes: ["TEXT"] }));
    const res = await POST(makeReq(pdf()), params);
    expect(res.status).toBe(400);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("returns 400 when no file is present", async () => {
    const res = await POST(makeReq(null), params);
    expect(res.status).toBe(400);
  });

  it("returns 404 when the assignment is missing", async () => {
    prismaMock.assignment.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq(pdf()), params);
    expect(res.status).toBe(404);
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq(pdf()), params);
    expect(res.status).toBe(401);
  });

  it("teacher (course owner) is rejected 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
    const res = await POST(makeReq(pdf()), params);
    expect(res.status).toBe(403);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("teacher of another course is rejected 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t2", role: "teacher" } as never);
    mockedGate.mockResolvedValue(gate({ courseId: "c2" }) as never);
    const res = await POST(makeReq(pdf()), params);
    expect(res.status).toBe(403);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("student not enrolled is rejected 403", async () => {
    prismaMock.enrollment.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq(pdf()), params);
    expect(res.status).toBe(403);
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("enrolled student outside any MANAGED class is rejected 403 FREE_LEARNER_NO_ATTACHMENTS", async () => {
    mockedHasManagedMembership.mockResolvedValue(false);
    const res = await POST(makeReq(pdf()), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(JSON.stringify(body)).toContain("FREE_LEARNER_NO_ATTACHMENTS");
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("enrolled MANAGED-class student uploads (200, key returned)", async () => {
    const res = await POST(makeReq(pdf()), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ key: "courses/c1/a1/u1/file.pdf" });
    expect(mockedUpload).toHaveBeenCalledOnce();
  });

  it("admin enrolled + member uploads", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "admin1", role: "admin" } as never);
    const res = await POST(makeReq(pdf()), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data).toMatchObject({ key: "courses/c1/a1/u1/file.pdf" });
    expect(prismaMock.enrollment.findUnique).toHaveBeenCalled();
    expect(mockedHasManagedMembership).toHaveBeenCalledWith("admin1", "c1");
    expect(mockedUpload).toHaveBeenCalledOnce();
  });

  it("rate limit exceeded returns 429 and uploads nothing", async () => {
    mockedRateLimit.mockRejectedValue(new AuthError(429 as never, "Too many requests"));
    const res = await POST(makeReq(pdf()), params);
    expect(res.status).toBe(429);
    expect(mockedUpload).not.toHaveBeenCalled();
  });
});

describe("POST /api/lessons/[id]/submissions/upload — deadline & graded lock (#52)", () => {
  const past = new Date(Date.now() - 60_000);
  const future = new Date(Date.now() + 60_000);

  it("past due, allowLate=false => 403 and uploadSubmissionFile not called", async () => {
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ dueAt: past, allowLate: false }),
    );
    const res = await POST(makeReq(pdf()), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("The due date has passed");
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("past due, allowLate=true => 200", async () => {
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ dueAt: past, allowLate: true }),
    );
    const res = await POST(makeReq(pdf()), params);

    expect(res.status).toBe(200);
    expect(mockedUpload).toHaveBeenCalledOnce();
  });

  it("class override moves the due date into the future => 200", async () => {
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ dueAt: past, allowLate: false }),
    );
    mockedGate.mockResolvedValue(
      gate({ lessonOverride: { dueSet: true, dueAt: future } }) as never,
    );

    const res = await POST(makeReq(pdf()), params);

    expect(res.status).toBe(200);
    expect(mockedUpload).toHaveBeenCalledOnce();
  });

  it("existing GRADED submission => 409 and no upload", async () => {
    prismaMock.submission.findUnique.mockResolvedValue({ id: "s1", status: "GRADED" } as never);

    const res = await POST(makeReq(pdf()), params);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.error).toBe("This submission has already been graded");
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("existing RETURNED submission => 200", async () => {
    prismaMock.submission.findUnique.mockResolvedValue({ id: "s1", status: "RETURNED" } as never);

    const res = await POST(makeReq(pdf()), params);

    expect(res.status).toBe(200);
    expect(mockedUpload).toHaveBeenCalledOnce();
  });

  it("existing SUBMITTED submission => 200", async () => {
    prismaMock.submission.findUnique.mockResolvedValue({ id: "s1", status: "SUBMITTED" } as never);

    const res = await POST(makeReq(pdf()), params);

    expect(res.status).toBe(200);
    expect(mockedUpload).toHaveBeenCalledOnce();
  });

  it("teacher => 403 (unchanged)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);

    const res = await POST(makeReq(pdf()), params);

    expect(res.status).toBe(403);
    expect(mockedUpload).not.toHaveBeenCalled();
  });
});
