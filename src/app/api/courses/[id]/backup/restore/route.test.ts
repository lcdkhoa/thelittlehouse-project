import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/courses/[id]/backup/restore — re-validate + diff-sync
 * restore. Auth via requireCourseBackupAccess (mocked); upload parse, restore,
 * diff-summary, rate-limit (real RateLimitError), and audit seams mocked.
 */

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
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
  return { AuthError };
});

vi.mock("@/lib/course-backup-access", () => ({ requireCourseBackupAccess: vi.fn() }));
vi.mock("@/lib/course-backup-upload", () => ({ parseCourseBackupUpload: vi.fn() }));
vi.mock("@/lib/course-backup-restore", () => ({ restoreCourseBackup: vi.fn() }));
vi.mock("@/lib/course-backup-diff", () => ({
  summarizeDiff: vi.fn(() => ({ added: 1, updated: 0, removed: 0 })),
}));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { POST } from "./route";
import { AuthError } from "@/lib/auth";
import { requireCourseBackupAccess } from "@/lib/course-backup-access";
import { parseCourseBackupUpload } from "@/lib/course-backup-upload";
import { restoreCourseBackup } from "@/lib/course-backup-restore";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedAccess = vi.mocked(requireCourseBackupAccess);
const mockedParse = vi.mocked(parseCourseBackupUpload);
const mockedRestore = vi.mocked(restoreCourseBackup);
const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  mockedAccess.mockResolvedValue({ user: { id: "u-owner" }, course: { title: "Khóa A" } } as never);
  mockedParse.mockResolvedValue({ version: 1, courseId: "c1", modules: [] } as never);
});

describe("POST /api/courses/[id]/backup/restore", () => {
  it("restores and returns the diff + summary", async () => {
    mockedRestore.mockResolvedValue({ modules: [] } as never);

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.summary).toEqual({ added: 1, updated: 0, removed: 0 });
    expect(mockedRestore).toHaveBeenCalledWith("c1", expect.anything());
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-owner", impersonatedBy: undefined },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: "Khóa A",
      action: "RESTORE",
    });
  });

  it("maps a deny (403) from requireCourseBackupAccess", async () => {
    mockedAccess.mockRejectedValue(new AuthError(403, "Ultra required"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
    expect(mockedRestore).not.toHaveBeenCalled();
  });

  it("maps a parse failure (bad upload) through handleApiError", async () => {
    mockedParse.mockRejectedValue(new AuthError(403, "bad")); // reuse mapped error
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
    expect(mockedRestore).not.toHaveBeenCalled();
  });
});
