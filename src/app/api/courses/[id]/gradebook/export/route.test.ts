import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock } from "../../../../../../../test/prisma-mock";
import { FeatureError } from "@/lib/entitlements-core";

// `withFeature` (real) calls `requireFeature` from @/lib/entitlements before the
// handler, so that module must be mocked.
vi.mock("@/lib/entitlements", () => ({ requireFeature: vi.fn() }));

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

vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));
vi.mock("@/lib/gradebook", () => ({ buildGradebook: vi.fn(), gradebookToCsv: vi.fn() }));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { buildGradebook, gradebookToCsv } from "@/lib/gradebook";
import { requireFeature } from "@/lib/entitlements";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetAccess = vi.mocked(getCourseViewAccess);
const mockedBuildGradebook = vi.mocked(buildGradebook);
const mockedToCsv = vi.mocked(gradebookToCsv);
const mockedRequireFeature = vi.mocked(requireFeature);

function makeReq(): NextRequest {
  return {
    headers: new Headers(),
    method: "GET",
    url: "http://test/api/courses/c1/gradebook/export",
    json: async () => ({}),
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/gradebook/export", () => {
  it("returns a UTF-8 BOM CSV attachment for the owner", async () => {
    mockedRequireFeature.mockResolvedValue(undefined as never);
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
    mockedBuildGradebook.mockResolvedValue({ items: [], students: [] } as never);
    mockedToCsv.mockReturnValue("name,grade\nStu,90");

    const res = await GET(makeReq(), params);
    // Read raw bytes: Response.text() decodes UTF-8 and strips a leading BOM.
    const bytes = new Uint8Array(await res.arrayBuffer());

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toBe(
      'attachment; filename="gradebook-c1.csv"',
    );
    // UTF-8 BOM prefix so Excel opens Vietnamese names correctly.
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toContain("name,grade");
  });

  it("returns 403 FEATURE_LOCKED when the gradebook_export feature is gated", async () => {
    mockedRequireFeature.mockRejectedValue(
      new FeatureError("gradebook_export", { key: "ultra", name: "Ultra" }),
    );

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });

  it("returns 403 when a non-owner tries to export", async () => {
    mockedRequireFeature.mockResolvedValue(undefined as never);
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: false } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.success).toBe(false);
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });
});
