import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * API-handler tests for /api/modules/[id] (GET / PATCH / DELETE).
 *
 * Mocked seams: prisma, auth (real AuthError), entitlements (requireFeatureForTier),
 * course-access (context/view-access lookups), and the R2 body deleter.
 * `computeModuleLock` (module-gating), `serializeModule` (get-course), and the
 * password hashing (module-password) are REAL/pure — not mocked.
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
  const getAuthContext = vi.fn();
  const requireAuth = vi.fn(async (req) => {
    const ctx = await getAuthContext(req);
    if (!ctx?.user) throw new AuthError(401, "Authentication required");
    return ctx.user;
  });
  return {
    AuthError,
    getAuthContext,
    requireAuth,
    requirePermission: vi.fn(),
  };
});

vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));

vi.mock("@/lib/course-access", () => ({
  getCourseViewAccess: vi.fn(),
  getModuleContext: vi.fn(),
}));

vi.mock("@/utils/lesson-content", () => ({ deleteLessonContent: vi.fn() }));

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});
vi.mock("@/lib/course-edit-log", async (orig) => ({
  ...(await orig()),
  recordCourseEdit: vi.fn(),
}));

import { DELETE, GET, PATCH } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { getCourseViewAccess, getModuleContext } from "@/lib/course-access";
import { deleteLessonContent } from "@/utils/lesson-content";
import { hashModulePassword } from "@/lib/module-password";
import { enforceRateLimit } from "@/lib/rate-limit";
import { recordCourseEdit } from "@/lib/course-edit-log";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireFeature = vi.mocked(requireFeatureForTier);
const mockedGetCourseViewAccess = vi.mocked(getCourseViewAccess);
const mockedGetModuleContext = vi.mocked(getModuleContext);
const mockedDeleteLessonContent = vi.mocked(deleteLessonContent);
const mockedEnforceRateLimit = vi.mocked(enforceRateLimit);

function makeReq(body?: unknown, search = ""): NextRequest {
  const url = `http://localhost/api/modules/m1${search}`;
  return {
    headers: new Headers(),
    nextUrl: new URL(url),
    json: async () => body,
  } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "m1" }) };

const moduleCtx = { moduleId: "m1", courseId: "c1", ownerId: "u-owner", ownerTier: "premium" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedGetAuthContext.mockResolvedValue({ user: { id: "u-student", role: "student" } } as never);
});

describe("GET /api/modules/[id]", () => {
  it("không phiên ⇒ 401", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    const res = await GET(makeReq(), params);
    expect(res.status).toBe(401);
  });

  it("người đăng nhập chưa ghi danh + share khoá PRIVATE ⇒ 404 như cũ", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-student", role: "student" } } as never);
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: false,
      canViewContent: false,
    } as never);
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      title: "Mod 1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      sortOrder: 0,
      lessons: [],
      sections: [],
      course: { ownerId: "u-owner" },
      unlocks: [],
    });

    const res = await GET(makeReq(undefined, "?share=valid-share"), params);
    expect(res.status).toBe(404);
  });

  it("học sinh ghi danh: giữ nguyên video/audio bài thứ hai, không gọi rate limit khách", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: true,
      canViewContent: true,
    } as never);
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      title: "Mod 1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      sortOrder: 0,
      lessons: [
        {
          id: "l2",
          videoUrl: "https://v/second",
          bunnyVideoId: "bunny-second",
          audioUrl: "https://a/second",
          audioTranscript: "Transcript second",
          sortOrder: 1,
          unlocks: [],
        },
      ],
      sections: [],
      course: { ownerId: "u-owner" },
      unlocks: [],
    });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.lessons[0].videoUrl).toBe("https://v/second");
    expect(mockedEnforceRateLimit).not.toHaveBeenCalled();
  });

  it("returns the module with lessons intact when unlocked", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      title: "Mod 1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      sortOrder: 0,
      lessons: [{ id: "l1", videoUrl: "https://v/1", sortOrder: 0, unlocks: [] }],
      sections: [],
      course: { ownerId: "u-owner" },
      unlocks: [],
    });
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: true,
      canViewContent: true,
    } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.locked).toBe(false);
    expect(body.data.hasPassword).toBe(false);
    // videoUrl preserved for an unlocked viewer
    expect(body.data.lessons[0].videoUrl).toBe("https://v/1");
  });

  it("strips lesson videoUrl when the module is password-locked for the viewer", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      title: "Mod 1",
      passwordHash: hashModulePassword("secret"),
      availableFrom: null,
      availableUntil: null,
      sortOrder: 0,
      lessons: [{ id: "l1", videoUrl: "https://v/1", sortOrder: 0, unlocks: [] }],
      sections: [],
      course: { ownerId: "u-owner" },
      unlocks: [],
    });
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: true,
      canViewContent: true,
    } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.locked).toBe(true);
    expect(body.data.lockReasons).toContain("password");
    expect(body.data.hasPassword).toBe(true);
    expect(body.data.lessons[0].videoUrl).toBeNull();
  });

  it("returns 404 when the module does not exist", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue(null);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("returns 404 when the viewer cannot view the course", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      lessons: [],
      course: { ownerId: "u-owner" },
      unlocks: [],
    });
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "DRAFT",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: false,
      canViewContent: false,
    } as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
  });
});

describe("GET /api/modules/[id] — khoá nhóm/bài (D-410)", () => {
  const FUTURE = new Date("2999-01-01");
  const media = {
    videoUrl: "http://v",
    bunnyVideoId: "b",
    audioUrl: "http://a",
    audioTranscript: "t",
  };
  const FIELDS = ["videoUrl", "bunnyVideoId", "audioUrl", "audioTranscript"] as const;
  function tree() {
    return {
      id: "m1",
      courseId: "c1",
      title: "Mod 1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      sortOrder: 0,
      course: { ownerId: "u-owner" },
      unlocks: [],
      sections: [
        { id: "s1", passwordHash: "hash", availableFrom: null, availableUntil: null, unlocks: [] },
      ],
      lessons: [
        { id: "l1", sectionId: "s1", sortOrder: 1, ...media, passwordHash: null, unlocks: [] },
        { id: "l2", sectionId: null, sortOrder: 2, ...media, availableFrom: FUTURE, unlocks: [] },
        {
          id: "l3",
          sectionId: null,
          sortOrder: 3,
          ...media,
          passwordHash: "salt:hash",
          unlocks: [{ id: "u" }],
        },
      ],
    };
  }
  const access = (isOwnerOrAdmin: boolean) =>
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "u-owner",
      isOwnerOrAdmin,
      canView: true,
      canViewContent: true,
    } as never);

  it("học sinh: bài trong nhóm khoá và bài có lịch riêng bị giữ lại đủ 4 trường; bài đã mở thì không", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue(tree());
    access(false);
    const body = await (await GET(makeReq(), params)).json();
    const byId = (id: string) => body.data.lessons.find((l: { id: string }) => l.id === id);
    for (const id of ["l1", "l2"]) for (const k of FIELDS) expect(byId(id)[k]).toBeNull();
    for (const k of FIELDS) expect(byId("l3")[k]).not.toBeNull();
  });

  it("không bao giờ trả passwordHash/unlocks của bài; bài có hasPassword", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue(tree());
    access(false);
    const body = await (await GET(makeReq(), params)).json();
    for (const l of body.data.lessons) {
      expect(l).not.toHaveProperty("passwordHash");
      expect(l).not.toHaveProperty("unlocks");
    }
    expect(body.data.lessons.find((l: { id: string }) => l.id === "l3").hasPassword).toBe(true);
  });

  it("nhân sự (owner / co-teacher / admin — isOwnerOrAdmin) thấy đủ nội dung", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u-owner", role: "teacher" } } as never);
    prismaMock.module.findUnique.mockResolvedValue(tree());
    access(true);
    const body = await (await GET(makeReq(), params)).json();
    for (const l of body.data.lessons) for (const k of FIELDS) expect(l[k]).not.toBeNull();
  });

  it("truy vấn lọc unlock theo người xem ở bài và nhóm", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue(tree());
    access(false);
    await GET(makeReq(), params);
    const inc = prismaMock.module.findUnique.mock.calls[0][0].include;
    expect(inc.lessons.include.unlocks.where.userId).toBe("u1");
    expect(inc.sections.include.unlocks.where.userId).toBe("u1");
  });
});

describe("GET /api/modules/[id] — lịch theo lớp (P3-2)", () => {
  it("HỌC SINH: lớp bỏ mật khẩu chương ⇒ locked false, hasPassword false", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: { id: "u1", role: "student" } } as never);
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      title: "Mod 1",
      passwordHash: "hash",
      availableFrom: null,
      availableUntil: null,
      sortOrder: 0,
      lessons: [{ id: "l1", videoUrl: "https://v/1", sortOrder: 0, unlocks: [] }],
      sections: [],
      course: { ownerId: "u-owner" },
      unlocks: [],
    });
    mockedGetCourseViewAccess.mockResolvedValue({
      isOwnerOrAdmin: false,
      canViewContent: true,
    } as never);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      {
        moduleId: "m1",
        sectionId: null,
        lessonId: null,
        windowSet: false,
        availableFrom: null,
        availableUntil: null,
        dueSet: false,
        dueAt: null,
        passwordSet: true,
        passwordHash: null,
      },
    ]);
    const body = await (await GET(makeReq(), params)).json();
    expect(body.data.locked).toBe(false);
    expect(body.data.hasPassword).toBe(false);
  });
});

describe("PATCH /api/modules/[id]", () => {
  it("updates plain fields without invoking the module_access_lock gate", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", title: "Renamed", passwordHash: null });

    const res = await PATCH(makeReq({ title: "Renamed" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.hasPassword).toBe(false);
    expect(mockedRequireFeature).not.toHaveBeenCalled();
    expect(prismaMock.module.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "m1" } }),
    );
  });

  it("gates setting a password through module_access_lock and hashes it", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: "salt:hash" });

    const res = await PATCH(makeReq({ password: "secret" }), params);

    expect(res.status).toBe(200);
    expect(mockedRequireFeature).toHaveBeenCalledOnce();
    // Password is hashed (never stored plaintext).
    const call = prismaMock.module.update.mock.calls[0][0];
    expect(call.data.passwordHash).toBeTypeOf("string");
    expect(call.data.passwordHash).not.toBe("secret");
  });

  it("gates a scheduled-release window through module_access_lock", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: null });

    await PATCH(makeReq({ availableFrom: "2030-01-01T00:00:00.000Z" }), params);

    expect(mockedRequireFeature).toHaveBeenCalledOnce();
  });

  it("on a free-tier owner: admin bypasses module_access_lock (200 + write); owner/co-teacher get 403 FEATURE_LOCKED", async () => {
    mockedGetModuleContext.mockResolvedValue({ ...moduleCtx, ownerTier: "free" } as never);
    mockedRequireFeature.mockImplementation(async (tier, _key, opts) => {
      if (tier === "free" && !opts?.isAdmin) {
        throw new FeatureError("module_access_lock", "premium");
      }
    });
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: "salt:hash" });

    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    const adminRes = await PATCH(makeReq({ password: "secret" }), params);
    expect(adminRes.status).toBe(200);
    expect(prismaMock.module.update).toHaveBeenCalledTimes(1);

    for (const user of [
      { id: "u-owner", role: "teacher" },
      { id: "u-co", role: "teacher" },
    ]) {
      mockedRequirePermission.mockResolvedValue({ user } as never);
      const res = await PATCH(makeReq({ password: "secret" }), params);
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe("FEATURE_LOCKED");
    }
    expect(prismaMock.module.update).toHaveBeenCalledTimes(1);
  });

  it("clearing the password (null) is never gated", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: null });

    await PATCH(makeReq({ password: null }), params);

    expect(mockedRequireFeature).not.toHaveBeenCalled();
    const call = prismaMock.module.update.mock.calls[0][0];
    expect(call.data.passwordHash).toBeNull();
  });

  it("clearing only one bound while resending the other's unchanged value is never gated", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.findUnique.mockResolvedValue({
      availableFrom: new Date("2026-01-01T00:00:00.000Z"),
      availableUntil: new Date("2026-02-01T00:00:00.000Z"),
    });
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: null });

    // The dialog resends the whole form: availableFrom is unchanged (same
    // value it already had) while availableUntil is being cleared to null.
    // Only the clear is happening — nothing NEW is being set — so this must
    // not trip the module_access_lock gate (partial-clear variant of BUG #1).
    await PATCH(
      makeReq({ availableFrom: "2026-01-01T00:00:00.000Z", availableUntil: null }),
      params,
    );

    expect(mockedRequireFeature).not.toHaveBeenCalled();
  });

  it("still gates a fresh schedule bound even when the other bound was already set", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.module.findUnique.mockResolvedValue({
      availableFrom: null,
      availableUntil: new Date("2026-02-01T00:00:00.000Z"),
    });
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: null });

    // availableFrom is newly being set to non-null (previously null) → gated.
    await PATCH(makeReq({ availableFrom: "2026-01-01T00:00:00.000Z" }), params);

    expect(mockedRequireFeature).toHaveBeenCalledOnce();
  });

  it("on a free-tier owner: admin bypasses module_access_lock (200 + write); owner/co-teacher get 403 FEATURE_LOCKED", async () => {
    mockedGetModuleContext.mockResolvedValue({ ...moduleCtx, ownerTier: "free" } as never);
    mockedRequireFeature.mockImplementation(async (tier, _key, opts) => {
      if (tier === "free" && !opts?.isAdmin) {
        throw new FeatureError("module_access_lock", "premium");
      }
    });
    prismaMock.module.update.mockResolvedValue({ id: "m1", passwordHash: "salt:hash" });

    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    const adminRes = await PATCH(makeReq({ password: "secret" }), params);
    expect(adminRes.status).toBe(200);
    expect(prismaMock.module.update).toHaveBeenCalledTimes(1);

    for (const user of [
      { id: "u-owner", role: "teacher" },
      { id: "u-co", role: "teacher" },
    ]) {
      mockedRequirePermission.mockResolvedValue({ user } as never);
      const res = await PATCH(makeReq({ password: "secret" }), params);
      const body = await res.json();
      expect(res.status).toBe(403);
      expect(body.code).toBe("FEATURE_LOCKED");
    }
    expect(prismaMock.module.update).toHaveBeenCalledTimes(1);
  });

  it("returns 404 when the module context is missing", async () => {
    mockedGetModuleContext.mockResolvedValue(null);

    const res = await PATCH(makeReq({ title: "x" }), params);
    expect(res.status).toBe(404);
    expect(mockedRequirePermission).not.toHaveBeenCalled();
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PATCH(makeReq({ title: "x" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });

  it("returns 400 on invalid input (empty title)", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);

    const res = await PATCH(makeReq({ title: "" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.module.update).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/modules/[id]", () => {
  it("deletes the module and its lesson bodies, returning filesDeleted:true", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findMany.mockResolvedValue([{ id: "l1" }, { id: "l2" }]);
    prismaMock.module.delete.mockResolvedValue({ id: "m1" });
    mockedDeleteLessonContent.mockResolvedValue(undefined as never);

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "m1", filesDeleted: true });
    expect(prismaMock.module.delete).toHaveBeenCalledWith({ where: { id: "m1" } });
    expect(mockedDeleteLessonContent).toHaveBeenCalledTimes(2);
  });

  it("reports filesDeleted:false when an R2 delete throws", async () => {
    mockedGetModuleContext.mockResolvedValue(moduleCtx as never);
    mockedRequirePermission.mockResolvedValue({} as never);
    prismaMock.lesson.findMany.mockResolvedValue([{ id: "l1" }]);
    prismaMock.module.delete.mockResolvedValue({ id: "m1" });
    mockedDeleteLessonContent.mockRejectedValue(new Error("R2 down"));

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.filesDeleted).toBe(false);
  });

  it("returns 404 when the module context is missing", async () => {
    mockedGetModuleContext.mockResolvedValue(null);

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
    expect(prismaMock.module.delete).not.toHaveBeenCalled();
  });
});

describe("course edit log on /api/modules/[id]", () => {
  const mockedRecordCourseEdit = vi.mocked(recordCourseEdit);

  it("PATCH records UPDATE with changed fields only", async () => {
    mockedGetModuleContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.module.findUnique.mockResolvedValue({ title: "Old" } as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", title: "New", passwordHash: null });

    const res = await PATCH(makeReq({ title: "New" }), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "MODULE",
      targetId: "m1",
      targetLabel: "New",
      action: "UPDATE",
      fields: ["title"],
    });
  });

  it("PATCH { sortOrder } records REORDER on the course", async () => {
    mockedGetModuleContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.course.findUnique.mockResolvedValue({ title: "Khóa 1" } as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", title: "M1", passwordHash: null });

    const res = await PATCH(makeReq({ sortOrder: 2 }), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: expect.any(Function),
      action: "REORDER",
      fields: [],
    });
    const labelFn = mockedRecordCourseEdit.mock.calls[0][0].targetLabel as () => Promise<unknown>;
    await expect(labelFn()).resolves.toBe("Khóa 1");
  });

  it("module PATCH with password logs field name only", async () => {
    mockedGetModuleContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.module.findUnique.mockResolvedValue({ title: "M1" } as never);
    prismaMock.module.update.mockResolvedValue({ id: "m1", title: "M1", passwordHash: "h" });

    const res = await PATCH(makeReq({ password: "super-secret-pw" }), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledTimes(1);
    const call = mockedRecordCourseEdit.mock.calls[0][0];
    expect(call.fields).toContain("password");
    expect(JSON.stringify(call)).not.toContain("super-secret-pw");
  });

  it("DELETE records DELETE with module title read before delete", async () => {
    mockedGetModuleContext.mockResolvedValue({ courseId: "c1", ownerTier: "premium" } as never);
    mockedRequirePermission.mockResolvedValue({
      user: { id: "u-t", role: "teacher", impersonatedBy: null },
    } as never);
    prismaMock.module.findUnique.mockResolvedValue({ title: "Chương Bị Xoá" } as never);
    prismaMock.lesson.findMany.mockResolvedValue([]);
    prismaMock.module.delete.mockResolvedValue({ id: "m1" });

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(200);
    expect(mockedRecordCourseEdit).toHaveBeenCalledWith({
      courseId: "c1",
      actor: { id: "u-t", impersonatedBy: null },
      targetType: "MODULE",
      targetId: "m1",
      targetLabel: "Chương Bị Xoá",
      action: "DELETE",
    });
  });
});
