import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * API-handler tests for POST /api/modules/[id]/unlock (password unlock).
 *
 * Mocked seams: prisma, auth (real AuthError; getAuthContext + assertLearner),
 * course-access (getCourseViewAccess), rate-limit (mocked here; the real module
 * falls back to an in-process store since D-457 H3), guest helpers
 * (share-access / guest-sign / client-ip). The password verification
 * (module-password) is REAL/pure — we store a real hash of the expected
 * password on the mocked module row and drive both branches.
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
  return { AuthError, getAuthContext: vi.fn(), requireAuth: vi.fn(), assertLearner: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {}
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

// Nhánh khách (Guest #8): access-unlock gọi ba helper này — mock để test
// không phụ thuộc HMAC / header thật. Không case nào ở đây dùng `?share=`.
vi.mock("@/lib/share-access", () => ({ verifyShareToken: vi.fn() }));
vi.mock("@/lib/guest-sign", () => ({
  guestUnlockCookieName: (courseId: string) => `lh-guest-unlock-${courseId}`,
  signGuest: vi.fn(() => "signed-guest-token"),
  verifyGuest: vi.fn(() => null),
}));
vi.mock("@/lib/client-ip", () => ({ clientIp: vi.fn(() => "127.0.0.1") }));

// Cookie mở-khoá-mô-phỏng (D-349) — nhánh simulate ghi vào đây thay vì ModuleUnlock.
const cookieStore = { get: vi.fn(), set: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

import { POST } from "./route";
import { AuthError, assertLearner, getAuthContext } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { hashModulePassword } from "@/lib/module-password";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedAssertLearner = vi.mocked(assertLearner);
const mockedGetCourseViewAccess = vi.mocked(getCourseViewAccess);

function makeReq(body?: unknown, url = "http://localhost/api/modules/m1/unlock"): NextRequest {
  return {
    headers: new Headers(),
    json: async () => body,
    nextUrl: new URL(url),
  } as unknown as NextRequest;
}
const SIM_URL = "http://localhost/api/modules/m1/unlock?simulate=1";
const params = { params: Promise.resolve({ id: "m1" }) };
const learner = { id: "u1", email: "s@x.com", role: "student" };
const teacher = { id: "t1", email: "t@x.com", role: "teacher" };
const storedHash = hashModulePassword("correct-horse");

function armAccessible() {
  mockedGetAuthContext.mockResolvedValue({ user: learner } as never);
  mockedAssertLearner.mockReturnValue(undefined);
  prismaMock.module.findUnique.mockResolvedValue({ passwordHash: storedHash, courseId: "c1" });
  mockedGetCourseViewAccess.mockResolvedValue({
    visibility: "PUBLIC",
    ownerId: "u-owner",
    isOwnerOrAdmin: false,
    canView: true,
    canViewContent: true,
  } as never);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/modules/[id]/unlock", () => {
  it("records a ModuleUnlock on the correct password", async () => {
    armAccessible();
    prismaMock.moduleUnlock.upsert.mockResolvedValue({ id: "un1" });

    const res = await POST(makeReq({ password: "correct-horse" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { unlocked: true } });
    expect(prismaMock.moduleUnlock.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { moduleId_userId: { moduleId: "m1", userId: "u1" } },
      }),
    );
  });

  it("returns 403 on the wrong password and records nothing", async () => {
    armAccessible();

    const res = await POST(makeReq({ password: "wrong-guess" }), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("UNLOCK_PASSWORD_INCORRECT");
    expect(body.field).toBe("password");
    expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
  });

  it("returns 404 when the module does not exist", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: learner } as never);
    mockedAssertLearner.mockReturnValue(undefined);
    prismaMock.module.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq({ password: "x" }), params);
    expect(res.status).toBe(404);
  });

  it("returns 400 when the module is not password protected", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: learner } as never);
    mockedAssertLearner.mockReturnValue(undefined);
    prismaMock.module.findUnique.mockResolvedValue({ passwordHash: null, courseId: "c1" });
    mockedGetCourseViewAccess.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "u-owner",
      isOwnerOrAdmin: false,
      canView: true,
      canViewContent: true,
    } as never);

    const res = await POST(makeReq({ password: "x" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("Module is not password protected");
  });

  it("returns 400 when the password field is missing (zod)", async () => {
    armAccessible();

    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(400);
    expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
  });

  it("blocks a teacher via assertLearner (403)", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: teacher } as never);
    mockedAssertLearner.mockImplementation(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });

    const res = await POST(makeReq({ password: "x" }), params);
    expect(res.status).toBe(403);
    expect(prismaMock.module.findUnique).not.toHaveBeenCalled();
  });

  it("returns 401 when unauthenticated", async () => {
    // Không có user VÀ không có ?share= ⇒ khách không hợp lệ ⇒ 401.
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);

    const res = await POST(makeReq({ password: "x" }), params);
    expect(res.status).toBe(401);
  });

  // ── Mô phỏng học sinh chặt (D-349) ─────────────────────────────────────────
  describe("?simulate=1", () => {
    /** Nhân sự của khóa: chủ khóa / trợ giảng ACCEPTED / admin — `isOwnerOrAdmin`. */
    function armStaff(user = teacher) {
      mockedGetAuthContext.mockResolvedValue({ user } as never);
      mockedAssertLearner.mockImplementation((u: { role: string }) => {
        if (u.role === "teacher") {
          throw new AuthError(403, "Teachers cannot participate in courses as learners");
        }
      });
      prismaMock.module.findUnique.mockResolvedValue({ passwordHash: storedHash, courseId: "c1" });
      mockedGetCourseViewAccess.mockResolvedValue({
        visibility: "PUBLIC",
        ownerId: "t1",
        isOwnerOrAdmin: true,
        canView: true,
        canViewContent: true,
      } as never);
    }

    it("owner + correct password ⇒ cookie phiên được đặt, KHÔNG có dòng ModuleUnlock nào", async () => {
      armStaff();
      cookieStore.get.mockReturnValue(undefined);

      const res = await POST(makeReq({ password: "correct-horse" }, SIM_URL), params);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data).toEqual({ unlocked: true, simulated: true });
      expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
      expect(cookieStore.set).toHaveBeenCalledWith(
        "lh-sim-unlock-c1",
        "m1",
        expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }),
      );
      // Không maxAge ⇒ cookie phiên: tắt trình duyệt là phiên mô phỏng biến mất.
      expect(cookieStore.set.mock.calls[0][2]).not.toHaveProperty("maxAge");
    });

    it("nối thêm vào cookie đang có thay vì ghi đè", async () => {
      armStaff();
      cookieStore.get.mockReturnValue({ value: "m9" });

      await POST(makeReq({ password: "correct-horse" }, SIM_URL), params);
      expect(cookieStore.set).toHaveBeenCalledWith("lh-sim-unlock-c1", "m9,m1", expect.anything());
    });

    it("sai mật khẩu ⇒ 403, không cookie — chế độ này VẪN kiểm chứng được mật khẩu", async () => {
      armStaff();
      cookieStore.get.mockReturnValue(undefined);

      const res = await POST(makeReq({ password: "wrong-guess" }, SIM_URL), params);
      expect(res.status).toBe(403);
      expect(cookieStore.set).not.toHaveBeenCalled();
      expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
    });

    it("admin mô phỏng cũng đi nhánh này", async () => {
      armStaff({ id: "a1", email: "a@x.com", role: "admin" });
      cookieStore.get.mockReturnValue(undefined);

      const res = await POST(makeReq({ password: "correct-horse" }, SIM_URL), params);
      expect(res.status).toBe(200);
      expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
    });

    it("HỌC SINH gửi kèm simulate=1 vẫn đi đường thật: ghi ModuleUnlock, không cookie", async () => {
      armAccessible(); // isOwnerOrAdmin: false
      prismaMock.moduleUnlock.upsert.mockResolvedValue({ id: "un1" });

      const res = await POST(makeReq({ password: "correct-horse" }, SIM_URL), params);
      expect(res.status).toBe(200);
      expect(prismaMock.moduleUnlock.upsert).toHaveBeenCalled();
      expect(cookieStore.set).not.toHaveBeenCalled();
    });

    it("giáo viên NGOÀI đội ngũ khóa không dùng được nhánh mô phỏng (403)", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: teacher } as never);
      mockedAssertLearner.mockImplementation(() => {
        throw new AuthError(403, "Teachers cannot participate in courses as learners");
      });
      prismaMock.module.findUnique.mockResolvedValue({ passwordHash: storedHash, courseId: "c1" });
      mockedGetCourseViewAccess.mockResolvedValue({
        visibility: "PUBLIC",
        ownerId: "someone-else",
        isOwnerOrAdmin: false,
        canView: true,
        canViewContent: true,
      } as never);

      const res = await POST(makeReq({ password: "correct-horse" }, SIM_URL), params);
      expect(res.status).toBe(403);
      expect(cookieStore.set).not.toHaveBeenCalled();
      expect(prismaMock.moduleUnlock.upsert).not.toHaveBeenCalled();
    });

    it("giữ nguyên rate limit trên nhánh mô phỏng", async () => {
      armStaff();
      const { enforceRateLimit } = await import("@/lib/rate-limit");
      vi.mocked(enforceRateLimit).mockRejectedValueOnce(new Error("boom"));

      const res = await POST(makeReq({ password: "correct-horse" }, SIM_URL), params);
      expect(res.status).toBe(500); // lỗi rate-limit nổi lên handleApiError
      expect(cookieStore.set).not.toHaveBeenCalled();
    });

    it("module không đặt mật khẩu ⇒ 400 kể cả khi mô phỏng", async () => {
      mockedGetAuthContext.mockResolvedValue({ user: teacher } as never);
      prismaMock.module.findUnique.mockResolvedValue({ passwordHash: null, courseId: "c1" });
      mockedGetCourseViewAccess.mockResolvedValue({
        visibility: "PUBLIC",
        ownerId: "t1",
        isOwnerOrAdmin: true,
        canView: true,
        canViewContent: true,
      } as never);

      const res = await POST(makeReq({ password: "x" }, SIM_URL), params);
      expect(res.status).toBe(400);
    });
  });
});
