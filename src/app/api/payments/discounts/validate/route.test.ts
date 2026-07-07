import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/payments/discounts/validate. Auth, rate-limit and the
 * discount resolver are mocked; the zod schema runs for real. `resolveDiscountCode`
 * throws a real DomainError for invalid/expired codes, which handleApiError maps.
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

vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {
    constructor(message = "Too many requests") {
      super(message);
      this.name = "RateLimitError";
    }
  }
  return { RateLimitError, enforceRateLimit: vi.fn() };
});

vi.mock("@/lib/discounts", () => ({ resolveDiscountCode: vi.fn() }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { resolveDiscountCode } from "@/lib/discounts";
import { DomainError } from "@/lib/api-helpers";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedResolve = vi.mocked(resolveDiscountCode);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}

const user = { id: "u1", email: "u@x.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("POST /api/payments/discounts/validate", () => {
  it("returns the previewed amounts for a valid code", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 100000 });
    mockedResolve.mockResolvedValue({
      discount: { code: "SAVE30" },
      originalAmount: 100000,
      discountAmount: 30000,
      finalAmount: 70000,
    } as never);

    const res = await POST(makeReq({ code: "SAVE30", planKey: "premium", interval: "MONTH" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: { code: "SAVE30", originalAmount: 100000, discountAmount: 30000, finalAmount: 70000 },
    });
  });

  it("returns 400 INVALID_PLAN when no active price matches", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.planPrice.findFirst.mockResolvedValue(null);

    const res = await POST(makeReq({ code: "SAVE30", planKey: "ghost", interval: "MONTH" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "INVALID_PLAN" });
    expect(mockedResolve).not.toHaveBeenCalled();
  });

  it("maps an invalid/expired code to 400 INVALID_CODE", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 100000 });
    mockedResolve.mockRejectedValue(new DomainError("INVALID_CODE", 400));

    const res = await POST(makeReq({ code: "EXPIRED", planKey: "premium", interval: "MONTH" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "INVALID_CODE" });
  });

  it("returns 400 on an invalid body (zod)", async () => {
    mockedRequireAuth.mockResolvedValue(user as never);

    const res = await POST(makeReq({ code: "", planKey: "premium", interval: "MONTH" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(prismaMock.planPrice.findFirst).not.toHaveBeenCalled();
  });

  it("maps an AuthError to 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ code: "SAVE30", planKey: "premium", interval: "MONTH" }));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
  });
});
