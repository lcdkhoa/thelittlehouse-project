import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock } from "../../../../../../../test/prisma-mock";
import { FeatureError } from "@/lib/entitlements-core";

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));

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

vi.mock("@/lib/course-access", () => ({
  getCourseViewAccess: vi.fn(),
  getCourseOwner: vi.fn(),
}));
vi.mock("@/lib/gradebook", () => ({ buildGradebook: vi.fn(), gradebookToCsv: vi.fn() }));
vi.mock("@/lib/class-roster", () => ({ resolveClassForCourse: vi.fn() }));
vi.mock("@/lib/classroom-excel", () => ({ buildClassroomWorkbook: vi.fn() }));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { resolveClassForCourse } from "@/lib/class-roster";
import { getCourseViewAccess, getCourseOwner } from "@/lib/course-access";
import { buildGradebook, gradebookToCsv } from "@/lib/gradebook";
import { buildClassroomWorkbook } from "@/lib/classroom-excel";
import { requireFeatureForTier } from "@/lib/entitlements";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetAccess = vi.mocked(getCourseViewAccess);
const mockedGetCourseOwner = vi.mocked(getCourseOwner);
const mockedBuildGradebook = vi.mocked(buildGradebook);
const mockedToCsv = vi.mocked(gradebookToCsv);
const mockedRequireFeatureForTier = vi.mocked(requireFeatureForTier);
const mockedResolveClass = vi.mocked(resolveClassForCourse);
const mockedBuildWorkbook = vi.mocked(buildClassroomWorkbook);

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
  mockedGetCourseOwner.mockResolvedValue({
    courseId: "c1",
    ownerId: "u-owner",
    ownerTier: "ultra",
  } as never);
  mockedRequireFeatureForTier.mockResolvedValue(undefined as never);
  mockedBuildGradebook.mockResolvedValue({ items: [], students: [] } as never);
  mockedToCsv.mockReturnValue("name,grade\nStu,90");
  mockedBuildWorkbook.mockResolvedValue({
    xlsx: {
      writeBuffer: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
    },
  } as never);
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

  it("cho phép co-teacher (tier: free) export khi chủ khóa sở hữu gói Ultra", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-co", role: "teacher", tier: "free" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
    mockedGetCourseOwner.mockResolvedValue({
      courseId: "c1",
      ownerId: "u-owner",
      ownerTier: "ultra",
    } as never);
    mockedRequireFeatureForTier.mockResolvedValue(undefined as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).toHaveBeenCalledWith("ultra", "gradebook_export");
  });

  it("chặn 403 FEATURE_LOCKED khi chủ khóa không có gói Ultra", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher", tier: "free" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
    mockedGetCourseOwner.mockResolvedValue({
      courseId: "c1",
      ownerId: "u-owner",
      ownerTier: "free",
    } as never);
    mockedRequireFeatureForTier.mockRejectedValue(
      new FeatureError("gradebook_export", { key: "ultra", name: "Ultra" }),
    );

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.code).toBe("FEATURE_LOCKED");
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });

  it("admin bypasses feature check", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin", tier: "free" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
    mockedGetCourseOwner.mockResolvedValue({
      courseId: "c1",
      ownerId: "u-owner",
      ownerTier: "free",
    } as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRequireFeatureForTier).not.toHaveBeenCalled();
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

  describe("format=xlsx", () => {
    it("yêu cầu ?class= ⇒ 400 nếu thiếu", async () => {
      mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
      mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);

      const res = await GET(
        makeReq("http://test/api/courses/c1/gradebook/export?format=xlsx"),
        params,
      );
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain("chọn lớp học");
    });

    it("lớp OPEN ⇒ 400 (Rule §13.8)", async () => {
      mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
      mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
      mockedResolveClass.mockResolvedValue({ id: "cls-open", kind: "OPEN" } as never);

      const res = await GET(
        makeReq("http://test/api/courses/c1/gradebook/export?format=xlsx&class=cls-open"),
        params,
      );
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain("MANAGED");
    });

    it("lớp MANAGED ⇒ xuất file .xlsx thành công", async () => {
      mockedRequireAuth.mockResolvedValue({ id: "u-owner", role: "teacher" } as never);
      mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
      mockedResolveClass.mockResolvedValue({
        id: "cls1",
        kind: "MANAGED",
        title: "Lớp 1",
      } as never);

      const res = await GET(
        makeReq("http://test/api/courses/c1/gradebook/export?format=xlsx&class=cls1"),
        params,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("Content-Type")).toBe(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      expect(res.headers.get("Content-Disposition")).toContain('filename="so-diem-c1-L_p 1.xlsx"');
      expect(res.headers.get("Content-Disposition")).toContain(
        "filename*=UTF-8''so-diem-c1-L%E1%BB%9Bp%201.xlsx",
      );
      expect(mockedBuildWorkbook).toHaveBeenCalledWith("c1", "cls1");
    });
  });
});
