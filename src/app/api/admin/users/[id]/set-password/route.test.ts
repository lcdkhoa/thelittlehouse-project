import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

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
  return { AuthError, requireAdmin: vi.fn() };
});

vi.mock("@/lib/auth-server", () => ({
  auth: {
    api: {
      setUserPassword: vi.fn(),
      revokeUserSessions: vi.fn(),
    },
  },
}));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedSetPassword = vi.mocked(auth.api.setUserPassword);
const mockedRevokeUserSessions = vi.mocked(auth.api.revokeUserSessions);
const mockedLogAdminAction = vi.mocked(logAdminAction);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u-target" }) };
const admin = { id: "admin1", email: "admin@x.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
  mockedSetPassword.mockResolvedValue({} as never);
  mockedRevokeUserSessions.mockResolvedValue({} as never);
  prismaMock.user.update.mockResolvedValue({});
});

afterEach(() => {
  vi.useRealTimers();
});

describe("POST /api/admin/users/[id]/set-password", () => {
  it.each(["student", "teacher"] as const)(
    "sets temp password, flags mustChangePassword + 7-day expiry, revokes sessions after update for real %s",
    async (role) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-11-29T00:00:00.000Z"));
      prismaMock.user.findUnique.mockResolvedValue({
        email: "u@x.com",
        role,
        emailVerified: true,
        isDemo: false,
      });

      const res = await POST(makeReq(), params);
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body.data.id).toBe("u-target");
      expect(body.data.password).toHaveLength(12);
      expect(body.data.expiresAt).toBe("2026-12-06T00:00:00.000Z");

      expect(mockedSetPassword).toHaveBeenCalledWith({
        headers: expect.anything(),
        body: { userId: "u-target", newPassword: body.data.password },
      });
      expect(prismaMock.user.update).toHaveBeenCalledWith({
        where: { id: "u-target" },
        data: {
          mustChangePassword: true,
          tempPasswordExpiresAt: new Date("2026-12-06T00:00:00.000Z"),
        },
      });
      expect(mockedRevokeUserSessions).toHaveBeenCalledWith({
        body: { userId: "u-target" },
        headers: expect.anything(),
      });
      // Session revocation must happen AFTER setting the DB flag.
      const updateOrder = prismaMock.user.update.mock.invocationCallOrder[0];
      const revokeOrder = mockedRevokeUserSessions.mock.invocationCallOrder[0];
      expect(updateOrder).toBeLessThan(revokeOrder);
    },
  );

  it("for demo users, changes password without setting flags, expiry, or revoking sessions", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      email: "demo@x.com",
      role: "teacher",
      emailVerified: true,
      isDemo: true,
    });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.id).toBe("u-target");
    expect(body.data.password).toHaveLength(12);
    expect(body.data.expiresAt).toBeNull();
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(mockedRevokeUserSessions).not.toHaveBeenCalled();
  });

  it("returns 403 CANNOT_SET_ADMIN_PASSWORD when target is an admin (including self)", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      email: "other-admin@x.com",
      role: "admin",
      emailVerified: true,
      isDemo: false,
    });

    const res = await POST(makeReq(), { params: Promise.resolve({ id: "admin1" }) });
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("CANNOT_SET_ADMIN_PASSWORD");
    expect(mockedSetPassword).not.toHaveBeenCalled();
    expect(prismaMock.user.update).not.toHaveBeenCalled();
    expect(mockedRevokeUserSessions).not.toHaveBeenCalled();
  });

  it("returns 404 when the target is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
    expect(mockedSetPassword).not.toHaveBeenCalled();
  });

  it("maps a 401 and 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));
    expect((await POST(makeReq(), params)).status).toBe(401);

    mockedRequireAdmin.mockRejectedValueOnce(new AuthError(403, "Forbidden"));
    expect((await POST(makeReq(), params)).status).toBe(403);
  });

  it("logs audit detail without ever including the temporary password", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T00:00:00.000Z"));
    prismaMock.user.findUnique.mockResolvedValue({
      email: "u@x.com",
      role: "student",
      emailVerified: false,
      isDemo: false,
    });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(mockedLogAdminAction).toHaveBeenCalledWith({
      actor: admin,
      action: "user.set_password",
      resource: "user",
      targetId: "u-target",
      targetLabel: "u@x.com",
      detail: {
        forcedChange: true,
        expiresAt: "2026-12-06T00:00:00.000Z",
        emailVerified: false,
      },
    });
    expect(JSON.stringify(mockedLogAdminAction.mock.calls)).not.toContain(body.data.password);
  });
});
