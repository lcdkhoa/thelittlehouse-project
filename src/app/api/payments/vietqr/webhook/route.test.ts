import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for POST /api/payments/vietqr/webhook. The endpoint authenticates by an
 * HMAC over `${t}.${rawBody}` (no bank signature), so we compute REAL signatures
 * with node:crypto rather than mocking the verifier. Fulfillment side-effects
 * (subscription apply, session refresh, audit, email) are mocked; the zod schema
 * runs for real. `$transaction` runs the callback against the prisma mock.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/rate-limit", () => {
  class RateLimitError extends Error {
    constructor(message = "Too many requests") {
      super(message);
      this.name = "RateLimitError";
    }
  }
  return { RateLimitError, enforceRateLimit: vi.fn() };
});
vi.mock("@/lib/subscription", () => ({ applySubscriptionForOrder: vi.fn() }));
vi.mock("@/lib/session-cache", () => ({ refreshUserSessionCache: vi.fn() }));
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));
vi.mock("@/lib/email/templates", () => ({ adminOrderAutoActivatedEmail: vi.fn(() => ({})) }));

import { POST } from "./route";
import { applySubscriptionForOrder } from "@/lib/subscription";

const mockedApply = vi.mocked(applySubscriptionForOrder);

const SECRET = "test-secret";
const ACCOUNT = "1033229653";
const ORDER_CODE = "LH12345678901234567"; // LH + 17 digits

function creditText(amount: string, orderCode = ORDER_CODE) {
  return `Số dư TK VCB ${ACCOUNT} +${amount} VND lúc 12:00 07/07/2026. Ref ${orderCode}`;
}

/** Build a signed request over the given payload object. */
function makeReq(payload: unknown, opts: { sign?: boolean; header?: string } = {}): NextRequest {
  const rawBody = JSON.stringify(payload);
  const headers = new Headers();
  if (opts.header !== undefined) {
    headers.set("x-lh-signature", opts.header);
  } else if (opts.sign !== false) {
    const t = Math.floor(Date.now() / 1000);
    const v1 = crypto.createHmac("sha256", SECRET).update(`${t}.${rawBody}`).digest("hex");
    headers.set("x-lh-signature", `t=${t},v1=${v1}`);
  }
  return { headers, text: async () => rawBody } as unknown as NextRequest;
}

const vcbPayload = (amount: string, orderCode = ORDER_CODE) => ({
  package_name: "com.VCB",
  text: creditText(amount, orderCode),
  title: "VCB",
  timestamp: 1,
});

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  process.env.VIETQR_WEBHOOK_SECRET = SECRET;
  process.env.ADMIN_EMAIL = "";
});

afterAll(() => {
  delete process.env.VIETQR_WEBHOOK_SECRET;
});

describe("POST /api/payments/vietqr/webhook", () => {
  it("activates a matching PENDING order and grants the tier", async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: "o1",
      orderCode: ORDER_CODE,
      provider: "VIETQR",
      status: "PENDING",
      appliedAt: null,
      amount: 100000,
      rawPayload: null,
      userId: "u1",
      user: { name: "Buyer", email: "b@x.com" },
    });
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(makeReq(vcbPayload("100.000")));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { matched: true, orderCode: ORDER_CODE } });
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "PAID" }) }),
    );
    // 2nd arg is the prisma proxy (tx client); deep-comparing Vitest against the
    // catch-all Proxy trips its equality checker on Symbol.iterator, so assert
    // the args positionally instead.
    expect(mockedApply).toHaveBeenCalledOnce();
    expect(mockedApply.mock.calls[0][0]).toBe("o1");
    expect(mockedApply.mock.calls[0][1]).toBe(prismaMock);
  });

  it("returns 503 when the webhook secret is not configured", async () => {
    delete process.env.VIETQR_WEBHOOK_SECRET;

    const res = await POST(makeReq(vcbPayload("100.000")));
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body).toEqual({ success: false, error: "Webhook not configured" });
  });

  it("rejects an invalid signature with 401 and does not fulfill", async () => {
    const res = await POST(
      makeReq(vcbPayload("100.000"), { header: "t=9999999999,v1=" + "0".repeat(64) }),
    );
    const body = await res.json();

    expect(res.status).toBe(401);
    expect(body).toEqual({ success: false, error: "Invalid signature" });
    expect(prismaMock.order.findUnique).not.toHaveBeenCalled();
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("rejects a missing signature header with 401", async () => {
    const res = await POST(makeReq(vcbPayload("100.000"), { sign: false }));
    expect(res.status).toBe(401);
  });

  it("returns 400 on a body that fails the zod schema", async () => {
    // Valid signature but the payload is missing required fields.
    const res = await POST(makeReq({ text: "hi" }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
  });

  it("ignores non-VCB notifications (matched:false)", async () => {
    const res = await POST(makeReq({ package_name: "com.other", text: "x", timestamp: 1 }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({ matched: false, reason: "IGNORED_PACKAGE" });
    expect(prismaMock.order.findUnique).not.toHaveBeenCalled();
  });

  it("does not activate when the parsed amount mismatches (matched:false)", async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: "o1",
      orderCode: ORDER_CODE,
      provider: "VIETQR",
      status: "PENDING",
      appliedAt: null,
      amount: 100000,
      rawPayload: null,
      userId: "u1",
      user: { name: "Buyer", email: "b@x.com" },
    });

    const res = await POST(makeReq(vcbPayload("50.000")));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.reason).toBe("AMOUNT_MISMATCH");
    expect(mockedApply).not.toHaveBeenCalled();
    expect(prismaMock.order.updateMany).not.toHaveBeenCalled();
  });

  it("returns matched:false when the order is unknown", async () => {
    prismaMock.order.findUnique.mockResolvedValue(null);

    const res = await POST(makeReq(vcbPayload("100.000")));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.reason).toBe("ORDER_NOT_FOUND");
    expect(mockedApply).not.toHaveBeenCalled();
  });
});
