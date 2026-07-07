import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/admin/users/[id]/sessions/revoke — revoke one of a user's
 * sessions. Mocks prisma, auth, the Better Auth server API, and the audit seam.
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

vi.mock("@/lib/auth-server", () => ({ auth: { api: { revokeUserSession: vi.fn() } } }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedRevoke = vi.mocked(auth.api.revokeUserSession);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u-target" }) };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("POST /api/admin/users/[id]/sessions/revoke", () => {
  it("revokes the given session", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });

    const res = await POST(makeReq({ sessionToken: "sess-tok" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "u-target", revoked: true });
    expect(mockedRevoke).toHaveBeenCalledWith(
      expect.objectContaining({ body: { sessionToken: "sess-tok" } }),
    );
  });

  it("returns 400 when sessionToken is missing (zod)", async () => {
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(400);
    expect(mockedRevoke).not.toHaveBeenCalled();
  });

  it("returns 404 when the target is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq({ sessionToken: "x" }), params);
    expect(res.status).toBe(404);
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({ sessionToken: "x" }), params);
    expect(res.status).toBe(403);
  });
});
