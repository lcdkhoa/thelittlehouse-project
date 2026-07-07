import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for POST /api/admin/audit — record a client-initiated impersonation
 * event. Mocks prisma, auth, and the audit seam.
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

vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedAudit = vi.mocked(logAdminAction);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedRequireAdmin.mockResolvedValue({ id: "admin1" } as never);
});

describe("POST /api/admin/audit", () => {
  it("records an impersonation.start event", async () => {
    prismaMock.user.findUnique.mockResolvedValue({ email: "t@x.com" });

    const res = await POST(makeReq({ targetUserId: "u-target", action: "impersonate.start" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ ok: true });
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "impersonate.start", targetId: "u-target" }),
    );
  });

  it("returns 404 when the target user is missing", async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    const res = await POST(makeReq({ targetUserId: "ghost", action: "impersonate.start" }));
    expect(res.status).toBe(404);
    expect(mockedAudit).not.toHaveBeenCalled();
  });

  it("returns 400 on a disallowed action (zod)", async () => {
    const res = await POST(makeReq({ targetUserId: "u1", action: "impersonate.stop" }));
    expect(res.status).toBe(400);
  });

  it("maps a 403 from requireAdmin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Forbidden"));
    const res = await POST(makeReq({ targetUserId: "u1", action: "impersonate.start" }));
    expect(res.status).toBe(403);
  });
});
