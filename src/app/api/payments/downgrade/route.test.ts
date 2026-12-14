import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for POST /api/payments/downgrade. Auth and the credit-conversion
 * downgrade are mocked; the zod schema runs for real. `downgradeByCredit` throws
 * a real DomainError("DOWNGRADE_*") which handleApiError maps to 400.
 */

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

vi.mock("@/lib/subscription", () => ({ downgradeByCredit: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { downgradeByCredit } from "@/lib/subscription";
import { DomainError } from "@/lib/api-helpers";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedDowngrade = vi.mocked(downgradeByCredit);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const user = { id: "u1", email: "u@x.com" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("POST /api/payments/downgrade", () => {
  it("downgrades and returns the credit-conversion result", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    mockedDowngrade.mockResolvedValue({ tier: "premium", tierExpiresAt: new Date(0) } as never);

    const res = await POST(makeReq({ planKey: "premium" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data.tier).toBe("premium");
    expect(mockedDowngrade).toHaveBeenCalledWith("u1", "premium");
  });

  it("maps a DomainError to 400 with its code", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    mockedDowngrade.mockRejectedValue(new DomainError("DOWNGRADE_NOT_LOWER", 400));

    const res = await POST(makeReq({ planKey: "ultra" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "DOWNGRADE_NOT_LOWER" });
  });

  it("maps DomainError(errors.subscription.downgradeInGrace, 409) to 409", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    mockedDowngrade.mockRejectedValue(new DomainError("errors.subscription.downgradeInGrace", 409));

    const res = await POST(makeReq({ planKey: "premium" }));
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({ success: false, error: "errors.subscription.downgradeInGrace" });
  });

  it("returns 400 on an invalid body (zod)", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);

    const res = await POST(makeReq({}));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(mockedDowngrade).not.toHaveBeenCalled();
  });

  it("returns 400 when planKey exceeds 64 chars and does not call downgradeByCredit", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);

    const res = await POST(makeReq({ planKey: "x".repeat(65) }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(mockedDowngrade).not.toHaveBeenCalled();
  });

  it("maps an AuthError to 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ planKey: "premium" }));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
  });
});
