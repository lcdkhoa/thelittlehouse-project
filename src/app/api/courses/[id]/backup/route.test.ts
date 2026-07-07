import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for GET /api/courses/[id]/backup — download a JSON course backup. Auth
 * via requireCourseBackupAccess (mocked); the export builder, rate-limit (keep a
 * real RateLimitError for handleApiError), and audit seam are mocked.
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
vi.mock("@/lib/course-backup-export", () => ({ buildCourseBackup: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

import { GET } from "./route";
import { AuthError } from "@/lib/auth";
import { requireCourseBackupAccess } from "@/lib/course-backup-access";
import { buildCourseBackup } from "@/lib/course-backup-export";

const mockedAccess = vi.mocked(requireCourseBackupAccess);
const mockedBuild = vi.mocked(buildCourseBackup);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  vi.clearAllMocks();
  mockedAccess.mockResolvedValue({ user: { id: "u-owner" }, course: { title: "Khóa A" } } as never);
});

describe("GET /api/courses/[id]/backup", () => {
  it("returns a JSON attachment", async () => {
    mockedBuild.mockResolvedValue({ version: 1, courseId: "c1", modules: [] } as never);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/json");
    expect(res.headers.get("Content-Disposition")).toContain("attachment");
    const body = await res.json();
    expect(body.courseId).toBe("c1");
  });

  it("maps a deny (403) from requireCourseBackupAccess", async () => {
    mockedAccess.mockRejectedValue(new AuthError(403, "Ultra required"));
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
    expect(mockedBuild).not.toHaveBeenCalled();
  });
});
