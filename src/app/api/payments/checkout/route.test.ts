import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for POST /api/payments/checkout. The DB, auth, rate-limit, provider
 * adapter, plan context, discounts and email are all mocked; the zod schema and
 * `effectiveTier` (pure) run for real. See docs/testing-strategy.md.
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

vi.mock("@/lib/payments", () => ({ getProvider: vi.fn() }));
vi.mock("@/lib/payments/config", async () => {
  const actual =
    await vi.importActual<typeof import("@/lib/payments/config")>("@/lib/payments/config");
  return { ...actual, appBaseUrl: () => "http://localhost:3000" };
});
vi.mock("@/lib/subscription", () => ({ getPlanContext: vi.fn() }));
vi.mock("@/lib/discounts", () => ({ resolveCheckoutDiscount: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/email/templates", () => ({ adminOrderNotificationEmail: vi.fn(() => ({})) }));

import { POST } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getProvider } from "@/lib/payments";
import { getPlanContext } from "@/lib/subscription";
import { resolveCheckoutDiscount } from "@/lib/discounts";
import { sendEmail } from "@/lib/email";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetProvider = vi.mocked(getProvider);
const mockedGetPlanContext = vi.mocked(getPlanContext);
const mockedResolveDiscount = vi.mocked(resolveCheckoutDiscount);
const mockedSendEmail = vi.mocked(sendEmail);

function makeReq(body?: unknown, headers: Record<string, string> = {}): NextRequest {
  return { headers: new Headers(headers), json: async () => body } as unknown as NextRequest;
}

const freeUser = { id: "u1", email: "u@x.com", tier: "free", tierExpiresAt: null };

const ranks = { ranks: { free: 0, premium: 1, ultra: 2 }, monthly: {} };

function createPaymentMock(redirectUrl = "http://gw/pay") {
  const createPayment = vi.fn().mockResolvedValue({ redirectUrl });
  mockedGetProvider.mockReturnValue({ createPayment } as never);
  return createPayment;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.stubEnv("PAYMENT_GATEWAYS_ENABLED", "MOMO,VNPAY");
  // Default: no discount applies (checkout always calls the resolver now — an
  // AUTO campaign can apply even without a typed code).
  mockedResolveDiscount.mockResolvedValue(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/payments/checkout", () => {
  it("rejects disabled MOMO with 400 PAYMENT_PROVIDER_DISABLED on provider without creating an order, while VIETQR still works", async () => {
    vi.stubEnv("PAYMENT_GATEWAYS_ENABLED", "");
    mockedRequireAuth.mockResolvedValue(freeUser as never);

    const momoRes = await POST(
      makeReq({ planKey: "premium", interval: "MONTH", provider: "MOMO" }),
    );
    const momoBody = await momoRes.json();

    expect(momoRes.status).toBe(400);
    expect(momoBody.error).toBe("PAYMENT_PROVIDER_DISABLED");
    expect(momoBody.field).toBe("provider");
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(mockedGetProvider).not.toHaveBeenCalled();

    mockedGetPlanContext.mockResolvedValue(ranks as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({
      amount: 100000,
      plan: { key: "premium" },
    });
    prismaMock.order.create.mockResolvedValue({
      id: "o1",
      orderCode: "LH123",
      amount: 100000,
      planKey: "premium",
      interval: "MONTH",
      provider: "VIETQR",
    });
    createPaymentMock("http://localhost:3000/order?id=o1");

    const vqrRes = await POST(
      makeReq({ planKey: "premium", interval: "MONTH", provider: "VIETQR" }),
    );
    expect(vqrRes.status).toBe(200);
    expect(prismaMock.order.create).toHaveBeenCalledTimes(1);
  });

  it("creates a pending order and returns the gateway redirect URL", async () => {
    mockedRequireAuth.mockResolvedValue(freeUser as never);
    mockedGetPlanContext.mockResolvedValue(ranks as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({
      amount: 100000,
      plan: { key: "premium" },
    });
    prismaMock.order.create.mockResolvedValue({
      id: "o1",
      orderCode: "LH123",
      amount: 100000,
      planKey: "premium",
      interval: "MONTH",
      provider: "MOMO",
    });
    const createPayment = createPaymentMock();

    const res = await POST(makeReq({ planKey: "premium", interval: "MONTH", provider: "MOMO" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({
      success: true,
      data: { orderCode: "LH123", redirectUrl: "http://gw/pay" },
    });
    expect(prismaMock.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "u1",
          status: "PENDING",
          amount: 100000,
          provider: "MOMO",
        }),
      }),
    );
    expect(createPayment).toHaveBeenCalledOnce();
    // MoMo path never emails the admin (that is VietQR-only).
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("applies a discount snapshot and charges the final amount", async () => {
    mockedRequireAuth.mockResolvedValue(freeUser as never);
    mockedGetPlanContext.mockResolvedValue(ranks as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 100000, plan: { key: "premium" } });
    mockedResolveDiscount.mockResolvedValue({
      discount: { id: "d1" },
      originalAmount: 100000,
      discountAmount: 30000,
      finalAmount: 70000,
    } as never);
    prismaMock.order.create.mockResolvedValue({
      id: "o1",
      orderCode: "LH1",
      amount: 70000,
      planKey: "premium",
      interval: "MONTH",
      provider: "MOMO",
    });
    createPaymentMock();

    await POST(
      makeReq({ planKey: "premium", interval: "MONTH", provider: "MOMO", discountCode: "SAVE30" }),
    );

    expect(mockedResolveDiscount).toHaveBeenCalledOnce();
    expect(prismaMock.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: 70000,
          discountId: "d1",
          originalAmount: 100000,
          discountAmount: 30000,
        }),
      }),
    );
  });

  it("emails the admin on a VietQR checkout", async () => {
    process.env.ADMIN_EMAIL = "admin@x.com";
    mockedRequireAuth.mockResolvedValue(freeUser as never);
    mockedGetPlanContext.mockResolvedValue(ranks as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 100000, plan: { key: "premium" } });
    prismaMock.order.create.mockResolvedValue({
      id: "o1",
      orderCode: "LH2",
      amount: 100000,
      planKey: "premium",
      interval: "MONTH",
      provider: "VIETQR",
    });
    prismaMock.user.findUnique.mockResolvedValue({ name: "Buyer" });
    createPaymentMock("http://localhost:3000/order?code=LH2");

    const res = await POST(makeReq({ planKey: "premium", interval: "MONTH", provider: "VIETQR" }));

    expect(res.status).toBe(200);
    expect(mockedSendEmail).toHaveBeenCalledOnce();
  });

  it("returns 400 INVALID_PLAN when no active price matches", async () => {
    mockedRequireAuth.mockResolvedValue(freeUser as never);
    prismaMock.planPrice.findFirst.mockResolvedValue(null);

    const res = await POST(makeReq({ planKey: "ghost", interval: "MONTH", provider: "MOMO" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "INVALID_PLAN" });
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it("returns 400 INVALID_PLAN when planKey is 'free' (even with a 0-amount PlanPrice)", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      email: "u@x.com",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() - 2 * 86_400_000),
    } as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 0, plan: { key: "free" } });

    const res = await POST(makeReq({ planKey: "free", interval: "MONTH", provider: "VIETQR" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "INVALID_PLAN" });
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it("returns 400 INVALID_PLAN when planKey is 'free' even with a positive PlanPrice amount", async () => {
    mockedRequireAuth.mockResolvedValue(freeUser as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 99000, plan: { key: "free" } });
    mockedResolveDiscount.mockResolvedValue(null);

    const res = await POST(makeReq({ planKey: "free", interval: "MONTH", provider: "VIETQR" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "INVALID_PLAN" });
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it("returns 400 INVALID_PLAN when active PlanPrice has amount <= 0", async () => {
    mockedRequireAuth.mockResolvedValue(freeUser as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 0, plan: { key: "premium" } });

    const res = await POST(makeReq({ planKey: "premium", interval: "MONTH", provider: "VIETQR" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "INVALID_PLAN" });
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it("returns 400 INVALID_PLAN when finalAmount after discount is <= 0", async () => {
    mockedRequireAuth.mockResolvedValue(freeUser as never);
    mockedGetPlanContext.mockResolvedValue(ranks as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 99000, plan: { key: "premium" } });
    mockedResolveDiscount.mockResolvedValue({
      discount: { id: "d1" },
      originalAmount: 99000,
      discountAmount: 99000,
      finalAmount: 0,
    } as never);

    const res = await POST(makeReq({ planKey: "premium", interval: "MONTH", provider: "VIETQR" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "INVALID_PLAN" });
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it("returns 400 INVALID_PLAN when an active user requests planKey='free'", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      email: "u@x.com",
      tier: "premium",
      tierExpiresAt: new Date(Date.now() + 86400000),
    } as never);
    mockedGetPlanContext.mockResolvedValue(ranks as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 0, plan: { key: "free" } });

    const res = await POST(makeReq({ planKey: "free", interval: "MONTH", provider: "MOMO" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("INVALID_PLAN");
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it("allows buying a lower-ranked plan when the user is in grace", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      email: "u@x.com",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() - 2 * 86_400_000),
    } as never);
    mockedGetPlanContext.mockResolvedValue(ranks as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 99000, plan: { key: "premium" } });
    prismaMock.order.create.mockResolvedValue({
      id: "o-grace",
      orderCode: "LH-GRACE",
      amount: 99000,
      planKey: "premium",
      interval: "MONTH",
      provider: "MOMO",
    });
    createPaymentMock();

    const res = await POST(makeReq({ planKey: "premium", interval: "MONTH", provider: "MOMO" }));

    expect(res.status).toBe(200);
    expect(prismaMock.order.create).toHaveBeenCalledOnce();
  });

  it("returns 400 INVALID_TRANSITION when an active ultra user tries to buy premium", async () => {
    mockedRequireAuth.mockResolvedValue({
      id: "u1",
      email: "u@x.com",
      tier: "ultra",
      tierExpiresAt: new Date(Date.now() + 10 * 86_400_000),
    } as never);
    mockedGetPlanContext.mockResolvedValue(ranks as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({ amount: 99000, plan: { key: "premium" } });

    const res = await POST(makeReq({ planKey: "premium", interval: "MONTH", provider: "MOMO" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("INVALID_TRANSITION");
    expect(prismaMock.order.create).not.toHaveBeenCalled();
  });

  it("returns 400 on an invalid body (zod)", async () => {
    mockedRequireAuth.mockResolvedValue(freeUser as never);

    const res = await POST(makeReq({ planKey: "premium", interval: "WEEK", provider: "MOMO" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(prismaMock.planPrice.findFirst).not.toHaveBeenCalled();
  });

  it("maps an AuthError to 401 when unauthenticated", async () => {
    mockedRequireAuth.mockRejectedValue(new AuthError(401, "Authentication required"));

    const res = await POST(makeReq({ planKey: "premium", interval: "MONTH", provider: "MOMO" }));
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Authentication required" });
  });
});

describe("POST /api/payments/checkout — caller IP (D-455 F4)", () => {
  const body = { planKey: "premium", interval: "MONTH", provider: "MOMO" };

  beforeEach(() => {
    mockedRequireAuth.mockResolvedValue(freeUser as never);
    mockedGetPlanContext.mockResolvedValue(ranks as never);
    prismaMock.planPrice.findFirst.mockResolvedValue({
      amount: 100000,
      plan: { key: "premium" },
    });
    prismaMock.order.create.mockResolvedValue({
      id: "o1",
      orderCode: "LH123",
      amount: 100000,
      planKey: "premium",
      interval: "MONTH",
      provider: "MOMO",
    });
  });

  it("passes the last x-forwarded-for entry to the gateway, not a client-typed first one", async () => {
    const createPayment = createPaymentMock();

    await POST(makeReq(body, { "x-forwarded-for": "6.6.6.6, 1.2.3.4" }));

    expect(createPayment.mock.calls[0][1]).toEqual(
      expect.objectContaining({ clientIp: "1.2.3.4" }),
    );
  });

  it("passes cf-connecting-ip to the gateway when Cloudflare sets it", async () => {
    const createPayment = createPaymentMock();

    await POST(makeReq(body, { "cf-connecting-ip": "9.9.9.9", "x-forwarded-for": "6.6.6.6" }));

    expect(createPayment.mock.calls[0][1]).toEqual(
      expect.objectContaining({ clientIp: "9.9.9.9" }),
    );
  });

  it("passes 127.0.0.1 when no IP header exists (gateways need a value)", async () => {
    const createPayment = createPaymentMock();

    await POST(makeReq(body));

    expect(createPayment.mock.calls[0][1]).toEqual(
      expect.objectContaining({ clientIp: "127.0.0.1" }),
    );
  });
});
