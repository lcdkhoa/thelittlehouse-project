import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * Tests for POST|DELETE /api/admin/users/[id]/ban — ban / lift-ban via Better
 * Auth. Mocks prisma, auth (real AuthError for the self-ban guard), the Better
 * Auth server admin API, and the audit-log seam.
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

vi.mock("@/lib/auth-server", () => ({
  auth: { api: { banUser: vi.fn(), unbanUser: vi.fn() } },
}));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { DELETE, POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { auth } from "@/lib/auth-server";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedBan = vi.mocked(auth.api.banUser);
const mockedUnban = vi.mocked(auth.api.unbanUser);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u-target" }) };
const admin = { id: "admin1" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue(admin as never);
});

describe("POST /api/admin/users/[id]/ban", () => {
  it("bans the target user", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });

    const res = await POST(makeReq({ reason: "spam" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "u-target", banned: true });
    expect(mockedBan).toHaveBeenCalledOnce();
  });

  it("refuses to ban yourself (403)", async () => {
    const res = await POST(makeReq({}), { params: Promise.resolve({ id: "admin1" }) });
    expect(res.status).toBe(403);
    expect(mockedBan).not.toHaveBeenCalled();
  });

  it("returns 404 when the target is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(404);
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({}), params);
    expect(res.status).toBe(403);
  });
});

describe("DELETE /api/admin/users/[id]/ban", () => {
  it("lifts the ban", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ id: "u-target", banned: false });
    expect(mockedUnban).toHaveBeenCalledOnce();
  });

  it("returns 404 when the target is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });
});
