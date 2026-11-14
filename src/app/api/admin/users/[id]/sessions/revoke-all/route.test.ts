import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../../test/prisma-mock";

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

const { mockRevokeUserSessions } = vi.hoisted(() => ({ mockRevokeUserSessions: vi.fn() }));
vi.mock("@/lib/auth-server", () => ({
  auth: { api: { revokeUserSessions: mockRevokeUserSessions } },
}));

const { mockLogAdminAction } = vi.hoisted(() => ({ mockLogAdminAction: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: mockLogAdminAction }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";

const mockedRequireAdmin = vi.mocked(requireAdmin);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "u-target" }) };
const admin = { id: "admin-1", email: "admin@test.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
  mockRevokeUserSessions.mockResolvedValue({ success: true });
});

describe("POST /api/admin/users/[id]/sessions/revoke-all", () => {
  it("rejects unauthenticated requests (401)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(401, "Unauthorized"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(401);
  });

  it("rejects non-admin roles (403)", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("refuses to revoke own sessions (403 guard matching ban route)", async () => {
    const res = await POST(makeReq(), { params: Promise.resolve({ id: "admin-1" }) });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("You cannot sign yourself out of all devices");
    expect(mockRevokeUserSessions).not.toHaveBeenCalled();
  });

  it("returns 404 when user is not found", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
  });

  it("revokes all user sessions and logs admin action on success", async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u-target",
      email: "target@test.com",
    });

    const req = makeReq();
    const res = await POST(req, params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "u-target", revokedAll: true });

    expect(mockRevokeUserSessions).toHaveBeenCalledOnce();
    expect(mockRevokeUserSessions).toHaveBeenCalledWith({
      body: { userId: "u-target" },
      headers: req.headers,
    });

    expect(mockLogAdminAction).toHaveBeenCalledOnce();
    expect(mockLogAdminAction).toHaveBeenCalledWith({
      actor: admin,
      action: "sessions.revoke_all",
      resource: "user",
      targetId: "u-target",
      targetLabel: "target@test.com",
    });
  });
});
