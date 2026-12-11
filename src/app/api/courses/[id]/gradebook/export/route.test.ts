import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";
import { FeatureError } from "@/lib/entitlements-core";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

// The real owner-tier gate, fed by a stubbed catalog: the tests then observe what
// a co-teacher / owner / admin actually GETS (200 vs 403), not which mock was called.
const plans = vi.hoisted(() => ({ ultraOnly: new Set(["ultra"]) }));
vi.mock("@/lib/entitlements", () => ({
  requireFeatureForTier: vi.fn(async (tier: string | null | undefined, key: string) => {
    if (!plans.ultraOnly.has(tier ?? "free")) {
      throw new FeatureError(key, { key: "ultra", name: "Ultra" });
    }
  }),
}));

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
vi.mock("@/lib/classroom-excel", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/classroom-excel")>();
  return { ...actual, buildClassroomWorkbook: vi.fn() };
});
vi.mock("@/brands/server", () => ({
  getRequestBrand: vi.fn(async () => ({ siteName: "Nhà Nhỏ" })),
  getRequestBrandOrigin: vi.fn(async () => ({ origin: "https://nha-nho.test" })),
}));
vi.mock("@/lib/payments/config", () => ({ appBaseUrl: () => "https://fallback.test" }));

import { GET } from "./route";
import { requireAuth } from "@/lib/auth";
import { resolveClassForCourse } from "@/lib/class-roster";
import { getCourseViewAccess, getCourseOwner } from "@/lib/course-access";
import { buildGradebook, gradebookToCsv } from "@/lib/gradebook";
import { buildClassroomWorkbook } from "@/lib/classroom-excel";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetAccess = vi.mocked(getCourseViewAccess);
const mockedGetCourseOwner = vi.mocked(getCourseOwner);
const mockedBuildGradebook = vi.mocked(buildGradebook);
const mockedToCsv = vi.mocked(gradebookToCsv);
const mockedResolveClass = vi.mocked(resolveClassForCourse);
const mockedBuildWorkbook = vi.mocked(buildClassroomWorkbook);

const BASE = "http://test/api/courses/c1/gradebook/export";

function makeReq(query = "?class=cls1", locale?: string): NextRequest {
  const url = `${BASE}${query}`;
  return {
    headers: new Headers(),
    method: "GET",
    url,
    nextUrl: new URL(url),
    cookies: {
      get: (name: string) => (locale && name === "locale" ? { value: locale } : undefined),
    },
    json: async () => ({}),
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };

const OWNER = { id: "u-owner", role: "teacher", tier: "ultra" };
const CO_TEACHER_FREE = { id: "u-co", role: "teacher", tier: "free" };
const CO_TEACHER_ULTRA = { id: "u-co2", role: "teacher", tier: "ultra" };
const ADMIN = { id: "u-admin", role: "admin", tier: "free" };

function asStaff(user: object, ownerTier = "ultra") {
  mockedRequireAuth.mockResolvedValue(user as never);
  mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: true } as never);
  mockedGetCourseOwner.mockResolvedValue({
    courseId: "c1",
    ownerId: "u-owner",
    ownerTier,
  } as never);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedResolveClass.mockResolvedValue({
    id: "cls1",
    kind: "MANAGED",
    title: "Lớp Toán 10A",
  } as never);
  mockedBuildGradebook.mockResolvedValue({ items: [], students: [] } as never);
  mockedToCsv.mockReturnValue("name,grade\nStu,90");
  mockedBuildWorkbook.mockResolvedValue({
    xlsx: { writeBuffer: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])) },
  } as never);
  prismaMock.course.findUnique.mockResolvedValue({ slug: "toan-dai-so" });
});

describe("GET /api/courses/[id]/gradebook/export — roles & owner-tier gate", () => {
  it("owner (Ultra) ⇒ 200", async () => {
    asStaff(OWNER);
    expect((await GET(makeReq(), params)).status).toBe(200);
  });

  it("co-teacher on Free, owner on Ultra ⇒ 200 (inherits the owner's plan)", async () => {
    asStaff(CO_TEACHER_FREE, "ultra");
    expect((await GET(makeReq(), params)).status).toBe(200);
  });

  it("co-teacher on Ultra, owner on Free ⇒ 403 FEATURE_LOCKED (the actor's plan does not count)", async () => {
    asStaff(CO_TEACHER_ULTRA, "free");
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("FEATURE_LOCKED");
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });

  it("owner on Free ⇒ 403 FEATURE_LOCKED, no data built", async () => {
    asStaff({ ...OWNER, tier: "free" }, "free");
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("FEATURE_LOCKED");
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });

  it("admin ⇒ 200 even when the owner is on Free", async () => {
    asStaff(ADMIN, "free");
    expect((await GET(makeReq(), params)).status).toBe(200);
  });

  it("student ⇒ 403 with an i18n key, no data built", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: false } as never);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("errors.forbidden");
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });
});

describe("GET …/export — class scoping (§13.8), BOTH formats", () => {
  for (const format of ["", "&format=xlsx"]) {
    const label = format ? "xlsx" : "csv";

    it(`${label}: no ?class= ⇒ 400 errors.gradebookExport.classRequired`, async () => {
      asStaff(OWNER);
      const res = await GET(makeReq(format ? `?${format.slice(1)}` : ""), params);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("errors.gradebookExport.classRequired");
      expect(mockedBuildGradebook).not.toHaveBeenCalled();
      expect(mockedBuildWorkbook).not.toHaveBeenCalled();
    });

    it(`${label}: OPEN class ⇒ 400 errors.gradebookExport.openClass`, async () => {
      asStaff(OWNER);
      mockedResolveClass.mockResolvedValue({ id: "cls-open", kind: "OPEN" } as never);
      const res = await GET(makeReq(`?class=cls-open${format}`), params);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("errors.gradebookExport.openClass");
      expect(mockedBuildGradebook).not.toHaveBeenCalled();
      expect(mockedBuildWorkbook).not.toHaveBeenCalled();
    });

    it(`${label}: class of another course ⇒ 404 (anti-IDOR)`, async () => {
      asStaff(OWNER);
      mockedResolveClass.mockResolvedValue(null);
      const res = await GET(makeReq(`?class=cls-other${format}`), params);
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe("errors.gradebookExport.classNotFound");
      expect(mockedResolveClass).toHaveBeenCalledWith("cls-other", "c1");
    });
  }
});

describe("GET …/export — CSV (legacy)", () => {
  it("MANAGED class ⇒ UTF-8 BOM CSV of THAT class", async () => {
    asStaff(OWNER);
    const res = await GET(makeReq("?class=cls1"), params);
    const bytes = new Uint8Array(await res.arrayBuffer());

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="gradebook-c1.csv"');
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toContain("name,grade");
    expect(mockedBuildGradebook).toHaveBeenCalledWith("c1", { classId: "cls1" });
  });

  it("owner CSV export of a class whose student name starts with '=' carries '=' prefixed with quote (#53)", async () => {
    asStaff(OWNER);
    const { gradebookToCsv: realGradebookToCsv } =
      await vi.importActual<typeof import("@/lib/gradebook")>("@/lib/gradebook");
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 100 }],
      students: [
        {
          user: { id: "u1", name: "=cmd()", email: "u1@x.com", image: null },
          cells: { l1: { score: 90 } },
        },
      ],
      totalStudents: 1,
    } as never);
    mockedToCsv.mockImplementationOnce(realGradebookToCsv);

    const res = await GET(makeReq("?class=cls1"), params);
    const text = new TextDecoder().decode(new Uint8Array(await res.arrayBuffer()));

    expect(res.status).toBe(200);
    expect(text).toContain("'=cmd(),u1@x.com,90");
  });
});

describe("GET …/export — xlsx", () => {
  it("MANAGED class ⇒ .xlsx named so-diem-[slug]-[class]-[YYYYMMDD] (spec §2.4.6)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-27T18:30:00Z")); // 28/09 in Vietnam
    asStaff(OWNER);
    const res = await GET(makeReq("?class=cls1&format=xlsx"), params);
    vi.useRealTimers();

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(res.headers.get("Content-Disposition")).toBe(
      "attachment; filename=\"so-diem-toan-dai-so-lop-toan-10a-20260928.xlsx\"; filename*=UTF-8''so-diem-toan-dai-so-lop-toan-10a-20260928.xlsx",
    );
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("builds the workbook in the teacher's locale, authored by the request brand", async () => {
    asStaff(OWNER);
    await GET(makeReq("?class=cls1&format=xlsx", "en"), params);
    const [courseId, classId, opts] = mockedBuildWorkbook.mock.calls[0];
    expect([courseId, classId]).toEqual(["c1", "cls1"]);
    expect(opts.creator).toBe("Nhà Nhỏ");
    expect(opts.t("teach.gradebook.excel.colName")).toBe("Full name");
  });

  it("English locale ⇒ 'gradebook-' file prefix", async () => {
    asStaff(OWNER);
    const res = await GET(makeReq("?class=cls1&format=xlsx", "en"), params);
    expect(res.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="gradebook-toan-dai-so-lop-toan-10a-\d{8}\.xlsx"/,
    );
  });

  it("class without a title ⇒ 'lop' in the file name", async () => {
    asStaff(OWNER);
    mockedResolveClass.mockResolvedValue({ id: "cls1", kind: "MANAGED", title: "" } as never);
    const res = await GET(makeReq("?class=cls1&format=xlsx"), params);
    expect(res.headers.get("Content-Disposition")).toMatch(/so-diem-toan-dai-so-lop-\d{8}\.xlsx/);
  });

  it("passes the request brand origin to the workbook builder", async () => {
    asStaff(OWNER);
    await GET(makeReq("?class=cls1&format=xlsx"), params);
    expect(mockedBuildWorkbook.mock.calls[0][2].origin).toBe("https://nha-nho.test");
  });
});

describe("GET …/export — chọn trang tính bằng sheets= (spec 2026-11-24 §7)", () => {
  it("không có sheets ⇒ gọi build với 5 sheet mặc định", async () => {
    asStaff(OWNER);
    await GET(makeReq("?class=cls1&format=xlsx"), params);
    expect(mockedBuildWorkbook.mock.calls[0][2].sheets).toEqual([
      "gradebook",
      "progress",
      "attempts",
      "video",
      "discussion",
    ]);
  });

  it("sheets=video,catalog ⇒ truyền đúng thứ tự", async () => {
    asStaff(OWNER);
    await GET(makeReq("?class=cls1&format=xlsx&sheets=video,catalog"), params);
    expect(mockedBuildWorkbook.mock.calls[0][2].sheets).toEqual(["video", "catalog"]);
  });

  it("sheets=xyz ⇒ 400 errors.gradebookExport.noSheets, không dựng workbook", async () => {
    asStaff(OWNER);
    const res = await GET(makeReq("?class=cls1&format=xlsx&sheets=xyz"), params);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("errors.gradebookExport.noSheets");
    expect(mockedBuildWorkbook).not.toHaveBeenCalled();
  });

  describe("module kiểm tra tổng kết bằng finalModule= (D-473)", () => {
    it("vắng finalModule ⇒ builder nhận finalTestModuleId: null", async () => {
      asStaff(OWNER);
      const res = await GET(makeReq("?class=cls1&format=xlsx"), params);
      expect(res.status).toBe(200);
      expect(mockedBuildWorkbook.mock.calls[0][2].finalTestModuleId).toBeNull();
    });

    it("finalModule rỗng ⇒ builder nhận finalTestModuleId: null", async () => {
      asStaff(OWNER);
      const res = await GET(makeReq("?class=cls1&format=xlsx&finalModule="), params);
      expect(res.status).toBe(200);
      expect(mockedBuildWorkbook.mock.calls[0][2].finalTestModuleId).toBeNull();
    });

    it("finalModule thuộc khoá ⇒ builder nhận đúng id", async () => {
      asStaff(OWNER);
      prismaMock.module.findFirst.mockResolvedValue({ id: "mod-final" });
      const res = await GET(makeReq("?class=cls1&format=xlsx&finalModule=mod-final"), params);
      expect(res.status).toBe(200);
      expect(prismaMock.module.findFirst).toHaveBeenCalledWith({
        where: { id: "mod-final", courseId: "c1" },
        select: { id: true },
      });
      expect(mockedBuildWorkbook.mock.calls[0][2].finalTestModuleId).toBe("mod-final");
    });

    it("finalModule khoá khác (findFirst trả null) ⇒ 400 errors.gradebookExport.finalModuleNotFound", async () => {
      asStaff(OWNER);
      prismaMock.module.findFirst.mockResolvedValue(null);
      const res = await GET(makeReq("?class=cls1&format=xlsx&finalModule=mod-other"), params);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe("errors.gradebookExport.finalModuleNotFound");
      expect(mockedBuildWorkbook).not.toHaveBeenCalled();
    });

    it("học sinh vẫn 403 trước khi tới bước kiểm tra module (không query module)", async () => {
      mockedRequireAuth.mockResolvedValue({
        id: "u-student",
        role: "student",
        tier: "free",
      } as never);
      mockedGetAccess.mockResolvedValue({ isOwnerOrAdmin: false } as never);
      const res = await GET(makeReq("?class=cls1&format=xlsx&finalModule=mod-final"), params);
      expect(res.status).toBe(403);
      expect(prismaMock.module.findFirst).not.toHaveBeenCalled();
    });
  });
});
