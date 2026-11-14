import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * handleUnlock (D-410): mở khoá bằng mật khẩu cho chương / nhóm / bài. Cùng khung mock
 * với test route chương cũ; mật khẩu thật (module-password) là pure nên không mock.
 */

const learner = { id: "u1", email: "s@x.com", role: "student" };
const teacher = { id: "t1", email: "t@x.com", role: "teacher" };
const storedHash = hashModulePassword("correct-horse");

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
  return {
    AuthError,
    requireAuth: vi.fn(),
    getAuthContext: vi.fn(async () => ({ user: { id: "u1", email: "s@x.com", role: "student" } })),
    assertLearner: vi.fn(),
  };
});

vi.mock("@/lib/share-access", () => ({
  verifyShareToken: vi.fn(async () => true),
}));

vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

const cookieStore = { get: vi.fn(), set: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/lib/class-schedule", () => ({ loadViewerTargetOverride: vi.fn(async () => null) }));

import { handleUnlock } from "./access-unlock";
import { loadViewerTargetOverride } from "@/lib/class-schedule";
import { AuthError, assertLearner, getAuthContext, requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { enforceRateLimit } from "@/lib/rate-limit";
import { verifyShareToken } from "@/lib/share-access";
import { guestUnlockCookieName, signGuest, verifyGuest } from "@/lib/guest-sign";
import { hashModulePassword } from "@/lib/module-password";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetCourseViewAccess = vi.mocked(getCourseViewAccess);
const mockedVerifyShareToken = vi.mocked(verifyShareToken);

function makeReq(body?: unknown, url = "http://localhost/api/x/t1/unlock"): NextRequest {
  return {
    headers: new Headers(),
    json: async () => body,
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}

beforeEach(() => {
  process.env.BETTER_AUTH_SECRET = "super-secret-better-auth-key-for-tests-12345";
  resetPrismaMock();
  vi.clearAllMocks();
  vi.mocked(loadViewerTargetOverride).mockResolvedValue(null);
  mockedRequireAuth.mockResolvedValue(learner as never);
  mockedGetAuthContext.mockImplementation(async () => {
    try {
      const user = await mockedRequireAuth();
      return { user: user ?? null };
    } catch {
      return { user: null };
    }
  });
  mockedVerifyShareToken.mockResolvedValue(true);
});

const CASES = [
  {
    scope: "module",
    find: "module",
    unlock: "moduleUnlock",
    key: "moduleId_userId",
    idField: "moduleId",
    label: "Module",
    row: (h: string | null) => ({ passwordHash: h, courseId: "c1" }),
  },
  {
    scope: "section",
    find: "section",
    unlock: "sectionUnlock",
    key: "sectionId_userId",
    idField: "sectionId",
    label: "Section",
    row: (h: string | null) => ({ passwordHash: h, module: { courseId: "c1" } }),
  },
  {
    scope: "lesson",
    find: "lesson",
    unlock: "lessonUnlock",
    key: "lessonId_userId",
    idField: "lessonId",
    label: "Lesson",
    row: (h: string | null) => ({ passwordHash: h, module: { courseId: "c1" } }),
  },
] as const;

describe.each(CASES)("handleUnlock — $scope", (c) => {
  function arm() {
    mockedRequireAuth.mockResolvedValue(learner as never);
    mockedAssertLearner.mockReturnValue(undefined);
    prismaMock[c.find].findUnique.mockResolvedValue(c.row(storedHash));
    mockedGetCourseViewAccess.mockResolvedValue({
      isOwnerOrAdmin: false,
      canViewContent: true,
    } as never);
  }
  const call = (body: unknown, url?: string) => handleUnlock(makeReq(body, url), c.scope, "t1");

  it("đúng mật khẩu ⇒ ghi unlock của ĐÚNG bảng", async () => {
    arm();
    const res = await call({ password: "correct-horse" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, data: { unlocked: true } });
    expect(prismaMock[c.unlock].upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { [c.key]: { [c.idField]: "t1", userId: "u1" } } }),
    );
  });

  it("sai mật khẩu ⇒ 403, không ghi", async () => {
    arm();
    const res = await call({ password: "nope" });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("UNLOCK_PASSWORD_INCORRECT");
    expect(body.field).toBe("password");
    expect(prismaMock[c.unlock].upsert).not.toHaveBeenCalled();
  });

  it("đích không có mật khẩu ⇒ 400", async () => {
    arm();
    prismaMock[c.find].findUnique.mockResolvedValue(c.row(null));
    const res = await call({ password: "x" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe(`${c.label} is not password protected`);
  });

  it("không xem được nội dung ⇒ 404", async () => {
    arm();
    mockedGetCourseViewAccess.mockResolvedValue({
      isOwnerOrAdmin: false,
      canViewContent: false,
    } as never);
    const res = await call({ password: "correct-horse" });
    expect(res.status).toBe(404);
    expect(prismaMock[c.unlock].upsert).not.toHaveBeenCalled();
  });

  it("đích không tồn tại ⇒ 404", async () => {
    arm();
    prismaMock[c.find].findUnique.mockResolvedValue(null);
    const res = await call({ password: "x" });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe(`${c.label} not found`);
  });

  it("thiếu trường password ⇒ 400 (zod), không ghi", async () => {
    arm();
    expect((await call({})).status).toBe(400);
    expect(prismaMock[c.unlock].upsert).not.toHaveBeenCalled();
  });

  it("chưa đăng nhập ⇒ 401", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));
    expect((await call({ password: "x" })).status).toBe(401);
  });

  it("giáo viên (không mô phỏng) bị assertLearner chặn TRƯỚC mọi truy vấn", async () => {
    mockedRequireAuth.mockResolvedValue(teacher as never);
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });
    expect((await call({ password: "correct-horse" })).status).toBe(403);
    expect(prismaMock[c.find].findUnique).not.toHaveBeenCalled();
  });

  it("rate limit theo người + đích, tên riêng theo tầng", async () => {
    arm();
    await call({ password: "correct-horse" });
    expect(vi.mocked(enforceRateLimit)).toHaveBeenCalledWith(
      "u1:t1",
      expect.objectContaining({ name: `${c.scope}-unlock`, limit: 10, windowSec: 300 }),
    );
  });

  describe("?simulate=1 (D-349)", () => {
    const SIM = "http://localhost/api/x/t1/unlock?simulate=1";
    function armStaff() {
      mockedGetAuthContext.mockResolvedValue({ user: teacher as never });
      mockedAssertLearner.mockImplementation((u: { role: string }) => {
        if (u.role === "teacher") throw new AuthError(403, "Teachers cannot learn");
      });
      prismaMock[c.find].findUnique.mockResolvedValue(c.row(storedHash));
      mockedGetCourseViewAccess.mockResolvedValue({
        isOwnerOrAdmin: true,
        canViewContent: true,
      } as never);
      cookieStore.get.mockReturnValue(undefined);
    }

    it("nhân sự + đúng mật khẩu ⇒ cookie phiên, KHÔNG ghi DB", async () => {
      armStaff();
      const res = await call({ password: "correct-horse" }, SIM);
      expect(res.status).toBe(200);
      expect((await res.json()).data).toEqual({ unlocked: true, simulated: true });
      expect(cookieStore.set).toHaveBeenCalledWith(
        "lh-sim-unlock-c1",
        "t1",
        expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }),
      );
      expect(prismaMock[c.unlock].upsert).not.toHaveBeenCalled();
    });

    it("nhân sự + sai mật khẩu ⇒ 403, không cookie", async () => {
      armStaff();
      expect((await call({ password: "wrong" }, SIM)).status).toBe(403);
      expect(cookieStore.set).not.toHaveBeenCalled();
    });

    it("nối thêm vào cookie đang có, không ghi đè", async () => {
      armStaff();
      cookieStore.get.mockReturnValue({ value: "m9" });
      await call({ password: "correct-horse" }, SIM);
      expect(cookieStore.set).toHaveBeenCalledWith("lh-sim-unlock-c1", "m9,t1", expect.anything());
    });

    it("HỌC SINH gửi kèm simulate=1 vẫn đi đường thật", async () => {
      arm();
      const res = await call({ password: "correct-horse" }, SIM);
      expect(res.status).toBe(200);
      expect(prismaMock[c.unlock].upsert).toHaveBeenCalled();
      expect(cookieStore.set).not.toHaveBeenCalled();
    });

    it("giáo viên NGOÀI đội ngũ không dùng được nhánh mô phỏng (403)", async () => {
      armStaff();
      mockedGetCourseViewAccess.mockResolvedValue({
        isOwnerOrAdmin: false,
        canViewContent: true,
      } as never);
      expect((await call({ password: "correct-horse" }, SIM)).status).toBe(403);
      expect(cookieStore.set).not.toHaveBeenCalled();
      expect(prismaMock[c.unlock].upsert).not.toHaveBeenCalled();
    });
  });
});

describe("handleUnlock — mật khẩu của lớp (P3-5)", () => {
  const classHash = hashModulePassword("lop-sang");
  const classOverride = (passwordHash: string | null) => ({
    windowSet: false,
    availableFrom: null,
    availableUntil: null,
    dueSet: false,
    dueAt: null,
    passwordSet: true,
    passwordHash,
  });

  beforeEach(() => {
    mockedRequireAuth.mockResolvedValue(learner as never);
    mockedGetCourseViewAccess.mockResolvedValue({
      canViewContent: true,
      isOwnerOrAdmin: false,
    } as never);
    prismaMock.module.findUnique.mockResolvedValue({ passwordHash: storedHash, courseId: "c1" });
  });

  it("lớp đặt mật khẩu riêng ⇒ mật khẩu LỚP mở được", async () => {
    vi.mocked(loadViewerTargetOverride).mockResolvedValue(classOverride(classHash) as never);
    const res = await handleUnlock(makeReq({ password: "lop-sang" }), "module", "m1");
    expect(res.status).toBe(200);
    expect(prismaMock.moduleUnlock.upsert).toHaveBeenCalled();
  });

  it("lớp đặt mật khẩu riêng ⇒ mật khẩu KHOÁ không còn mở được", async () => {
    vi.mocked(loadViewerTargetOverride).mockResolvedValue(classOverride(classHash) as never);
    const res = await handleUnlock(makeReq({ password: "correct-horse" }), "module", "m1");
    expect(res.status).toBe(403);
  });

  it("lớp bỏ mật khẩu ⇒ 400 'not password protected'", async () => {
    vi.mocked(loadViewerTargetOverride).mockResolvedValue(classOverride(null) as never);
    const res = await handleUnlock(makeReq({ password: "x" }), "module", "m1");
    expect(res.status).toBe(400);
  });

  it("CHỦ KHOÁ mô phỏng ⇒ dùng mật khẩu KHOÁ, không đọc ghi đè", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: teacher as never });
    mockedGetCourseViewAccess.mockResolvedValue({
      canViewContent: true,
      isOwnerOrAdmin: true,
    } as never);
    const res = await handleUnlock(
      makeReq({ password: "correct-horse" }, "http://localhost/api/x/t1/unlock?simulate=1"),
      "module",
      "m1",
    );
    expect(res.status).toBe(200);
    expect(loadViewerTargetOverride).not.toHaveBeenCalled();
  });
});

describe("handleUnlock — nhánh khách (Guest #8, D-443)", () => {
  const GUEST_URL = "http://localhost/api/modules/m1/unlock?share=valid-share-token";

  beforeEach(() => {
    mockedGetAuthContext.mockResolvedValue({ user: null });
    prismaMock.module.findUnique.mockResolvedValue({
      passwordHash: storedHash,
      courseId: "course-guest-1",
    } as never);
    cookieStore.get.mockReturnValue(undefined);
  });

  it("khách token hợp lệ + đúng mật khẩu ⇒ 200, đặt cookie ký HMAC, KHÔNG ghi DB", async () => {
    mockedVerifyShareToken.mockResolvedValue(true);

    const res = await handleUnlock(
      makeReq({ password: "correct-horse" }, GUEST_URL),
      "module",
      "m1",
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toEqual({ unlocked: true });

    // KHÔNG ghi DB
    expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
    expect(prismaMock.sectionUnlock.upsert).not.toHaveBeenCalled();
    expect(prismaMock.lessonUnlock.upsert).not.toHaveBeenCalled();

    // Đặt cookie ký HMAC
    expect(cookieStore.set).toHaveBeenCalledTimes(1);
    const [cookieName, signedValue, options] = cookieStore.set.mock.calls[0];
    expect(cookieName).toBe(guestUnlockCookieName("course-guest-1"));
    expect(options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });

    const verified = verifyGuest<{ courseId: string; token: string; ids: string[] }>(
      signedValue,
      "unlock",
    );
    expect(verified).toMatchObject({
      courseId: "course-guest-1",
      token: "valid-share-token",
      ids: ["m1"],
    });
  });

  it("khách gộp id cũ khi mở thêm mục mới", async () => {
    mockedVerifyShareToken.mockResolvedValue(true);
    const oldCookie = signGuest(
      { courseId: "course-guest-1", token: "valid-share-token", ids: ["m0"] },
      "unlock",
    );
    cookieStore.get.mockReturnValue({ value: oldCookie });

    const res = await handleUnlock(
      makeReq({ password: "correct-horse" }, GUEST_URL),
      "module",
      "m1",
    );
    expect(res.status).toBe(200);

    const [, signedValue] = cookieStore.set.mock.calls[0];
    const verified = verifyGuest<{ ids: string[] }>(signedValue, "unlock");
    expect(verified?.ids).toEqual(["m0", "m1"]);
  });

  it("khách token sai ⇒ 404 không lộ khoá", async () => {
    mockedVerifyShareToken.mockResolvedValue(false);

    const res = await handleUnlock(
      makeReq(
        { password: "correct-horse" },
        "http://localhost/api/modules/m1/unlock?share=invalid",
      ),
      "module",
      "m1",
    );
    expect(res.status).toBe(404);
    expect(cookieStore.set).not.toHaveBeenCalled();
    expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
  });

  it("khách sai mật khẩu ⇒ 403 UNLOCK_PASSWORD_INCORRECT", async () => {
    mockedVerifyShareToken.mockResolvedValue(true);

    const res = await handleUnlock(
      makeReq({ password: "wrong-password" }, GUEST_URL),
      "module",
      "m1",
    );
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe("UNLOCK_PASSWORD_INCORRECT");
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("chưa đăng nhập và không có share token ⇒ 401", async () => {
    const res = await handleUnlock(
      makeReq({ password: "correct-horse" }, "http://localhost/api/modules/m1/unlock"),
      "module",
      "m1",
    );
    expect(res.status).toBe(401);
  });

  it("người đã đăng nhập gửi kèm share token KHÔNG đi nhánh khách (ghi DB của người đó)", async () => {
    mockedRequireAuth.mockResolvedValue(learner as never);
    mockedGetAuthContext.mockResolvedValue({ user: learner as never });
    mockedGetCourseViewAccess.mockResolvedValue({
      canViewContent: true,
      isOwnerOrAdmin: false,
    } as never);

    const res = await handleUnlock(
      makeReq({ password: "correct-horse" }, GUEST_URL),
      "module",
      "m1",
    );
    expect(res.status).toBe(200);
    // Ghi DB cho learner
    expect(prismaMock.moduleUnlock.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { moduleId: "m1", userId: "u1" },
      }),
    );
    // Không ghi cookie khách
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
});
