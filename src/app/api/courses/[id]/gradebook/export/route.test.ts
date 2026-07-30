import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock } from "../../../../../../../test/prisma-mock";
import { FeatureError } from "@/lib/entitlements-core";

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
vi.mock("@/lib/class-roster", () => ({ resolveClassForCourse: vi.fn() }));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { resolveClassForCourse } from "@/lib/class-roster";
import { getCourseViewAccess } from "@/lib/course-access";
import { buildGradebook, gradebookToCsv } from "@/lib/gradebook";
import { requireFeature } from "@/lib/entitlements";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetAccess = vi.mocked(getCourseViewAccess);
const mockedBuildGradebook = vi.mocked(buildGradebook);
const mockedToCsv = vi.mocked(gradebookToCsv);
const mockedRequireFeature = vi.mocked(requireFeature);
const mockedResolveClass = vi.mocked(resolveClassForCourse);

function makeReq(url = "http://test/api/courses/c1/gradebook/export"): NextRequest {
  return {
    headers: new Headers(),
    method: "GET",
    url,
    nextUrl: new URL(url),
    json: async () => ({}),
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireFeature.mockResolvedValue(undefined as never);
  mockedBuildGradebook.mockResolvedValue({ items: [], students: [] } as never);
  mockedToCsv.mockReturnValue("name,grade\nStu,90");
});

describe("GET /api/courses/[id]/gradebook/export", () => {
  it("returns a UTF-8 BOM CSV attachment for the owner", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);

    const res = await GET(makeReq(), params);
    const bytes = new Uint8Array(await res.arrayBuffer());

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="gradebook-c1.csv"');
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toContain("name,grade");
  });

  it("CHỦ KHÓA export được", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
    expect((await GET(makeReq(), params)).status).toBe(200);
  });

  it("TRỢ GIẢNG ACCEPTED (isOwnerOrAdmin) export được", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-co", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
    expect((await GET(makeReq(), params)).status).toBe(200);
  });

  it("ADMIN export được", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
    expect((await GET(makeReq(), params)).status).toBe(200);
  });

  it("HỌC VIÊN ⇒ 403", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: false } as never);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });

  it("?class= của khóa khác ⇒ 404 (anti-IDOR)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
    mockedResolveClass.mockResolvedValue(null);

    const res = await GET(
      makeReq("http://test/api/courses/c1/gradebook/export?class=cls-other"),
      params,
    );
    expect(res.status).toBe(404);
    expect(mockedResolveClass).toHaveBeenCalledWith("cls-other", "c1");
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });

  it("có ?class= ⇒ buildGradebook nhận classId", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
    mockedResolveClass.mockResolvedValue({ id: "cls1" } as never);

    const res = await GET(
      makeReq("http://test/api/courses/c1/gradebook/export?class=cls1"),
      params,
    );
    expect(res.status).toBe(200);
    expect(mockedBuildGradebook).toHaveBeenCalledWith("c1", { classId: "cls1" });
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
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: false } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.success).toBe(false);
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });
});
