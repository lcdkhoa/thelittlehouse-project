import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for POST /api/account/role — apply the student/teacher choice to the
 * current user. Admin can never self-assign/demote.
 *
 * ⚠️ Lịch sử quan trọng: route này từng gọi `auth.api.updateUser({ body: { role } })`
 * và **luôn ném 400** — admin plugin khai `user.role` là `input:false`
 * (`better-auth/dist/plugins/admin/schema.mjs`) và `getFields` spread plugin SAU
 * `additionalFields` nên plugin thắng ⇒ `parseInputData` ném
 * `FIELD_NOT_ALLOWED: "role is not allowed to be set"`. Không ai phát hiện vì
 * chưa có caller nào (D-326 là caller đầu tiên). Test cũ xanh vì nó mock
 * `auth.api.updateUser` — đúng loại "test tự bịa response che bug thật".
 * Nay `role` ghi thẳng bằng prisma, cache Redis làm mới bằng
 * `refreshUserSessionCache` (D-122).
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
  return { AuthError, requireAuth: vi.fn() };
});

const refreshUserSessionCache = vi.hoisted(() => vi.fn());
vi.mock("@/lib/session-cache", () => ({ refreshUserSessionCache }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";

const mockedRequireAuth = vi.mocked(requireAuth);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  refreshUserSessionCache.mockResolvedValue(undefined);
});

describe("POST /api/account/role", () => {
  it("applies the teacher choice to a student", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.user.update.mockResolvedValue({ id: "u1", role: "teacher" });

    const res = await POST(makeReq({ role: "teacher" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.role).toBe("teacher");
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u1" },
        data: { role: "teacher", roleChosenAt: expect.any(Date) },
      }),
    );
  });

  it("never demotes an admin (no-op, keeps admin) nhưng vẫn đóng dấu để không kẹt ở cổng", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);
    prismaMock.user.update.mockResolvedValue({ id: "u-admin", role: "admin" });

    const res = await POST(makeReq({ role: "student" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.role).toBe("admin");
    // Mốc được ghi, vai KHÔNG bị hạ.
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u-admin" },
        data: { roleChosenAt: expect.any(Date) },
      }),
    );
    const call = prismaMock.user.update.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(call.data).not.toHaveProperty("role");
  });

  it("returns 400 on an invalid role like 'admin' (zod) và KHÔNG ghi gì", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);

    const res = await POST(makeReq({ role: "admin" }));

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(refreshUserSessionCache).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq({ role: "teacher" }));
    expect(res.status).toBe(401);
  });

  it("làm mới snapshot session trong Redis SAU khi ghi — thiếu bước này là vòng lặp ở cổng", async () => {
    const order: string[] = [];
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.user.update.mockImplementation(async () => {
      order.push("prisma");
      return { id: "u1", role: "teacher" };
    });
    refreshUserSessionCache.mockImplementation(async () => {
      order.push("cache");
    });

    const res = await POST(makeReq({ role: "teacher" }));

    expect(res.status).toBe(200);
    // Đọc DB rồi mới bơm vào Redis: đảo lại là cache nhận hàng CŨ
    // (roleChosenAt null) ⇒ AuthGuard đá về /onboarding/role vô hạn.
    expect(order).toEqual(["prisma", "cache"]);
    expect(refreshUserSessionCache).toHaveBeenCalledWith("u1");
  });

  it("admin cũng được làm mới cache — không có nhánh nào bỏ qua bước này", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "a1", role: "admin" } as never);
    prismaMock.user.update.mockResolvedValue({ id: "a1", role: "admin" });

    await POST(makeReq({ role: "student" }));

    expect(refreshUserSessionCache).toHaveBeenCalledWith("a1");
  });

  it("teacher chọn lại 'teacher' vẫn ghi mốc (không có nhánh sớm theo vai)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.user.update.mockResolvedValue({ id: "t1", role: "teacher" });

    const res = await POST(makeReq({ role: "teacher" }));

    expect(res.status).toBe(200);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "t1" },
        data: { role: "teacher", roleChosenAt: expect.any(Date) },
      }),
    );
  });

  it("student chọn 'student' — đường phổ biến nhất của cổng — vẫn trả 200 và đóng dấu", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "s1", role: "student" } as never);
    prismaMock.user.update.mockResolvedValue({ id: "s1", role: "student" });

    const res = await POST(makeReq({ role: "student" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "s1", role: "student" });
    expect(refreshUserSessionCache).toHaveBeenCalledWith("s1");
  });

  // R-04 / D-464: `termsAcceptedAt` null + `roleChosenAt` null = tài khoản OAuth
  // mới. Chỉ nhóm này bị hỏi consent; tài khoản cũ (đã chọn vai trò) đổi vai
  // bằng RoleSwitchModal vẫn chạy được mà không cần `acceptTerms`.
  describe("consent tại cổng (R-04 / D-464)", () => {
    const gateUser = (overrides: Record<string, unknown> = {}) =>
      ({ id: "u-gate", role: "student", roleChosenAt: null, ...overrides }) as never;

    function updateData() {
      const call = prismaMock.user.update.mock.calls[0][0] as { data: Record<string, unknown> };
      return call.data;
    }

    it("gate user without consent: 400 TERMS_NOT_ACCEPTED field acceptTerms, nothing written", async () => {
      mockedRequireAuth.mockResolvedValue(gateUser());
      prismaMock.user.findUnique.mockResolvedValue({ termsAcceptedAt: null } as never);

      const res = await POST(makeReq({ role: "student" }));
      const body = await res.json();

      expect(res.status).toBe(400);
      // Mã lỗi + tên trường phải đi tới client: trang cổng dựa vào đó để tô đỏ
      // đúng ô tick thay vì hiện banner "không lưu được".
      expect(JSON.stringify(body)).toContain("TERMS_NOT_ACCEPTED");
      expect(JSON.stringify(body)).toContain("acceptTerms");
      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
        where: { id: "u-gate" },
        select: { termsAcceptedAt: true },
      });
      expect(prismaMock.user.update).not.toHaveBeenCalled();
      expect(refreshUserSessionCache).not.toHaveBeenCalled();
    });

    it("gate user with acceptTerms true: one update writes role, roleChosenAt, termsAcceptedAt and termsVersion", async () => {
      mockedRequireAuth.mockResolvedValue(gateUser());
      prismaMock.user.findUnique.mockResolvedValue({ termsAcceptedAt: null } as never);
      prismaMock.user.update.mockResolvedValue({ id: "u-gate", role: "teacher" });

      const res = await POST(makeReq({ role: "teacher", acceptTerms: true }));

      expect(res.status).toBe(200);
      expect(prismaMock.user.update).toHaveBeenCalledTimes(1);
      expect(updateData()).toMatchObject({
        role: "teacher",
        roleChosenAt: expect.any(Date),
        termsAcceptedAt: expect.any(Date),
        termsVersion: expect.anything(),
      });
    });

    it("legacy user (roleChosenAt set, termsAcceptedAt null) switches role without acceptTerms", async () => {
      mockedRequireAuth.mockResolvedValue(gateUser({ roleChosenAt: new Date() }));
      prismaMock.user.findUnique.mockResolvedValue({ termsAcceptedAt: null } as never);
      prismaMock.user.update.mockResolvedValue({ id: "u-gate", role: "teacher" });

      const res = await POST(makeReq({ role: "teacher" }));

      expect(res.status).toBe(200);
      expect(updateData()).toEqual({ role: "teacher", roleChosenAt: expect.any(Date) });
      expect(updateData()).not.toHaveProperty("termsAcceptedAt");
      expect(refreshUserSessionCache).toHaveBeenCalledWith("u-gate");
    });

    it("user who already accepted is not asked again and the old stamp is not overwritten", async () => {
      mockedRequireAuth.mockResolvedValue(gateUser());
      prismaMock.user.findUnique.mockResolvedValue({
        termsAcceptedAt: new Date("2025-01-01T00:00:00.000Z"),
      } as never);
      prismaMock.user.update.mockResolvedValue({ id: "u-gate", role: "student" });

      const res = await POST(makeReq({ role: "student" }));

      expect(res.status).toBe(200);
      expect(updateData()).not.toHaveProperty("termsAcceptedAt");
      expect(updateData()).not.toHaveProperty("termsVersion");
    });

    it("admin at the gate with acceptTerms true stamps consent but not role", async () => {
      mockedRequireAuth.mockResolvedValue(gateUser({ role: "admin" }));
      prismaMock.user.findUnique.mockResolvedValue({ termsAcceptedAt: null } as never);
      prismaMock.user.update.mockResolvedValue({ id: "u-gate", role: "admin" });

      const res = await POST(makeReq({ role: "student", acceptTerms: true }));

      expect(res.status).toBe(200);
      expect(updateData()).not.toHaveProperty("role");
      expect(updateData()).toMatchObject({
        roleChosenAt: expect.any(Date),
        termsAcceptedAt: expect.any(Date),
        termsVersion: expect.anything(),
      });
    });
  });
});
