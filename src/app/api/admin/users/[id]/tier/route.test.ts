import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * PATCH /api/admin/users/[id]/tier — admin grants a tier for a fixed number of
 * months. Auth, the audit log and the grant itself are mocked; the zod schema
 * runs for real.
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
vi.mock("@/lib/subscription", () => ({ grantTierByAdmin: vi.fn() }));

import { PATCH } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { grantTierByAdmin } from "@/lib/subscription";
import { DomainError } from "@/lib/api-helpers";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedGrant = vi.mocked(grantTierByAdmin);
const mockedAudit = vi.mocked(logAdminAction);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u1" }) };
const admin = { id: "a1", email: "admin@x.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("PATCH /api/admin/users/[id]/tier", () => {
  it("grants the tier for the requested number of months", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", email: "u@x.com", tier: "free" });
    const expiresAt = new Date("2026-10-11T00:00:00Z");
    const startedAt = new Date("2026-07-13T00:00:00Z");
    mockedGrant.mockResolvedValue({
      tier: "ultra",
      tierExpiresAt: expiresAt,
      tierStartedAt: startedAt,
    });

    const res = await PATCH(makeReq({ tier: "ultra", months: 3 }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.tier).toBe("ultra");
    expect(mockedGrant).toHaveBeenCalledWith("u1", "ultra", 3);
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "user.tier", resource: "user", targetId: "u1" }),
    );
  });

  it("resets to free without a duration", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", email: "u@x.com", tier: "ultra" });
    mockedGrant.mockResolvedValue({ tier: "free", tierExpiresAt: null, tierStartedAt: null });

    const res = await PATCH(makeReq({ tier: "free" }), params);

    expect(res.status).toBe(200);
    expect(mockedGrant).toHaveBeenCalledWith("u1", "free", undefined);
  });

  it("returns 400 when a paid tier is granted with no duration", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", email: "u@x.com", tier: "free" });
    mockedGrant.mockRejectedValue(new DomainError("ADMIN_GRANT_MONTHS_REQUIRED", 400));

    const res = await PATCH(makeReq({ tier: "premium" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "ADMIN_GRANT_MONTHS_REQUIRED" });
  });

  it("returns 400 on an unknown duration (zod)", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);

    const res = await PATCH(makeReq({ tier: "premium", months: 5 }), params);

    expect(res.status).toBe(400);
    expect(mockedGrant).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown user", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue(null);

    const res = await PATCH(makeReq({ tier: "premium", months: 1 }), params);

    expect(res.status).toBe(404);
    expect(mockedGrant).not.toHaveBeenCalled();
  });

  it("returns 403 for a non-admin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Admin only"));

    const res = await PATCH(makeReq({ tier: "premium", months: 1 }), params);

    expect(res.status).toBe(403);
  });
});
