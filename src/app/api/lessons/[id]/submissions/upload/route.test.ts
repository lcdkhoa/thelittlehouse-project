import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/lessons/[id]/submissions/upload — one authenticated R2
 * attachment upload with a server-side mime allowlist + size cap. Mocks prisma,
 * auth, the lesson gate, and the R2 upload helper; drives a fake FormData carrying
 * a Node `File`.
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
  return { AuthError, requireAuth: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getLessonGate: vi.fn() }));
vi.mock("@/utils/submission-content", () => ({
  submissionFileKey: vi.fn(() => "courses/c1/a1/u1/file.pdf"),
  uploadSubmissionFile: vi.fn(),
}));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { uploadSubmissionFile } from "@/utils/submission-content";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGate = vi.mocked(getLessonGate);
const mockedUpload = vi.mocked(uploadSubmissionFile);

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
});
