import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for POST /api/account/role — apply the student/teacher choice to the
 * current user. Admin can never self-assign/demote. Mocks prisma + auth + the
 * Better Auth server API.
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

vi.mock("@/lib/auth-server", () => ({ auth: { api: { updateUser: vi.fn() } } }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedUpdateUser = vi.mocked(auth.api.updateUser);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/account/role", () => {
  it("applies the teacher choice to a student", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", role: "teacher" });

    const res = await POST(makeReq({ role: "teacher" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.role).toBe("teacher");
    expect(mockedUpdateUser).toHaveBeenCalledWith(
      expect.objectContaining({ body: { role: "teacher" } }),
    );
  });

  it("never demotes an admin (no-op, keeps admin)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-admin", role: "admin" } as never);

    const res = await POST(makeReq({ role: "student" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.role).toBe("admin");
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  it("returns 400 on an invalid role like 'admin' (zod)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);

    const res = await POST(makeReq({ role: "admin" }));
    expect(res.status).toBe(400);
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  it("maps a 401 from requireAuth", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Sign in required"));
    const res = await POST(makeReq({ role: "teacher" }));
    expect(res.status).toBe(401);
  });

  it("đóng dấu roleChosenAt, và ghi prisma TRƯỚC updateUser để Redis nhận hàng mới", async () => {
    const order: string[] = [];
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.user.update.mockImplementation(async () => {
      order.push("prisma");
      return { id: "u1", role: "teacher" };
    });
    mockedUpdateUser.mockImplementation(async () => {
      order.push("updateUser");
      return {} as never;
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", role: "teacher" });

    const res = await POST(makeReq({ role: "teacher" }));

    expect(res.status).toBe(200);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u1" },
        data: { roleChosenAt: expect.any(Date) },
      }),
    );
    // Đảo thứ tự = refreshUserSessions bơm hàng CŨ (roleChosenAt null) vào Redis
    // ⇒ AuthGuard đá vòng vô hạn. Đây là lý do test này tồn tại.
    expect(order).toEqual(["prisma", "updateUser"]);
  });

  it("admin gọi vào KHÔNG bị hạ vai, nhưng vẫn được đóng dấu để không kẹt ở cổng", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "admin1", role: "admin" } as never);
    prismaMock.user.update.mockResolvedValue({ id: "admin1", role: "admin" });

    const res = await POST(makeReq({ role: "student" }));
    const body = await res.json();

    expect(body.data.role).toBe("admin");
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { roleChosenAt: expect.any(Date) } }),
    );
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  it("body sai (zod 400) thì KHÔNG đóng dấu — người dùng phải quay lại chọn thật", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u1", role: "student" } as never);

    const res = await POST(makeReq({ role: "admin" }));

    expect(res.status).toBe(400);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it("teacher chọn lại 'teacher' vẫn được đóng dấu (không có nhánh sớm theo vai)", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "t1", role: "teacher" } as never);
    prismaMock.user.update.mockResolvedValue({ id: "t1", role: "teacher" });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({ id: "t1", role: "teacher" });

    const res = await POST(makeReq({ role: "teacher" }));

    expect(res.status).toBe(200);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "t1" }, data: { roleChosenAt: expect.any(Date) } }),
    );
  });
});
