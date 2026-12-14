import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/admin/users/[id]/reset-password — kick off the standard
 * reset-email flow for a user. Mocks prisma, auth, the Better Auth server API,
 * and the audit-log seam.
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
  return { AuthError, requireAdmin: vi.fn() };
});

vi.mock("@/lib/auth-server", () => ({ auth: { api: { requestPasswordReset: vi.fn() } } }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { logAdminAction } from "@/lib/admin-audit";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedReset = vi.mocked(auth.api.requestPasswordReset);
const mockedAudit = vi.mocked(logAdminAction);

function makeReq(): NextRequest {
  return { headers: new Headers() } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u-target" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("POST /api/admin/users/[id]/reset-password", () => {
  it("requests a reset email for the target", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "u-target", sent: true });
    expect(mockedReset).toHaveBeenCalledWith(
      expect.objectContaining({ body: expect.objectContaining({ email: "t@x.com" }) }),
    );
  });

  it("returns 404 when the target is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(404);
    expect(mockedReset).not.toHaveBeenCalled();
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq(), params);
    expect(res.status).toBe(403);
  });

  it("blocks sending a reset link for another admin with 403 CANNOT_RESET_ADMIN_PASSWORD", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "other@x.com", role: "admin" });

    const res = await POST(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toBe("CANNOT_RESET_ADMIN_PASSWORD");
    expect(mockedReset).not.toHaveBeenCalled();
    expect(mockedAudit).not.toHaveBeenCalled();
  });

  it("allows an admin to send a reset link for their own account", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "admin1@x.com", role: "admin" });

    const res = await POST(makeReq(), { params: Promise.resolve({ id: "admin1" }) });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "admin1", sent: true });
    expect(mockedReset).toHaveBeenCalledOnce();
    expect(mockedAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "password.reset" }));
  });
});
