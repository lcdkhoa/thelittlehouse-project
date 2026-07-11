import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/courses/[id]/backup/restore/preview — validate an uploaded
 * backup and return a diff summary (writes nothing). Auth via
 * requireCourseBackupAccess (mocked); upload parse, preview, diff-summary, and
 * rate-limit (real RateLimitError) seams mocked.
 */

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
vi.mock("@/lib/course-backup-restore", () => ({ previewCourseBackupRestore: vi.fn() }));
vi.mock("@/lib/course-backup-diff", () => ({
  summarizeDiff: vi.fn(() => ({ added: 2, updated: 1, removed: 0 })),
}));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

import { POST } from "./route";
import { AuthError } from "@/lib/auth";
import { requireCourseBackupAccess } from "@/lib/course-backup-access";
import { parseCourseBackupUpload } from "@/lib/course-backup-upload";
import { previewCourseBackupRestore } from "@/lib/course-backup-restore";

const mockedAccess = vi.mocked(requireCourseBackupAccess);
const mockedParse = vi.mocked(parseCourseBackupUpload);
const mockedPreview = vi.mocked(previewCourseBackupRestore);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  mockedAccess.mockResolvedValue({ user: { id: "u-owner" }, course: { title: "Khóa A" } } as never);
  mockedParse.mockResolvedValue({ version: 1, courseId: "c1", modules: [] } as never);
});

describe("POST /api/courses/[id]/backup/restore/preview", () => {
  it("returns a diff + summary without mutating", async () => {
    mockedPreview.mockResolvedValue({ modules: [] } as never);

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.summary).toEqual({ added: 2, updated: 1, removed: 0 });
    expect(mockedPreview).toHaveBeenCalledWith("c1", expect.anything());
  });

  it("maps a deny (403) from requireCourseBackupAccess", async () => {
    mockedAccess.mockRejectedValue(new AuthError(403, "Ultra required"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
    expect(mockedPreview).not.toHaveBeenCalled();
  });
});
