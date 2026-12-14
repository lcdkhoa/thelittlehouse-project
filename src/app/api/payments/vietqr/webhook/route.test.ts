import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
const mockedCanceledEmail = vi.hoisted(() => vi.fn(() => ({})));
vi.mock("@/lib/email/templates", () => ({
  adminOrderAutoActivatedEmail: vi.fn(() => ({})),
  adminCanceledOrderPaymentEmail: mockedCanceledEmail,
}));

const { mockLogEvent, mockReportError } = vi.hoisted(() => ({
  mockLogEvent: vi.fn(),
  mockReportError: vi.fn(),
}));
vi.mock("@/lib/observability", () => ({
  logEvent: mockLogEvent,
  reportError: mockReportError,
}));

import { POST } from "./route";
import { applySubscriptionForOrder } from "@/lib/subscription";
import { sendEmail } from "@/lib/email";
import { enforceRateLimit } from "@/lib/rate-limit";

const mockedApply = vi.mocked(applySubscriptionForOrder);
const mockedSendEmail = vi.mocked(sendEmail);

const SECRET = "test-secret";
const ACCOUNT = "1033229653";
const ORDER_CODE = "LH12345678901234567"; // LH + 17 digits

function creditText(amount: string, orderCode = ORDER_CODE) {
  return `Số dư TK VCB ${ACCOUNT} +${amount} VND lúc 12:00 07/07/2026. Ref ${orderCode}`;
}

/** Build a signed request over the given payload object. */
function makeReq(
  payload: unknown,
  opts: { sign?: boolean; header?: string; ipHeaders?: Record<string, string> } = {},
): NextRequest {
  const rawBody = JSON.stringify(payload);
  const headers = new Headers(opts.ipHeaders ?? {});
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
    expect(mockLogEvent).toHaveBeenCalledWith("info", "payment", "vietqr order activated", {
      orderCode: ORDER_CODE,
      amount: 100000,
    });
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
    expect(mockLogEvent).toHaveBeenCalledWith(
      "warn",
      "payment",
      expect.stringContaining("signature"),
      expect.anything(),
    );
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

  const order = (over: Record<string, unknown> = {}) => ({
    id: "o1",
    orderCode: ORDER_CODE,
    provider: "VIETQR",
    status: "PENDING",
    appliedAt: null,
    amount: 100000,
    rawPayload: null,
    userId: "u1",
    user: { name: "Buyer", email: "b@x.com" },
    ...over,
  });

  it("degrades to NO_CREDIT_ANCHOR when the credited account is not ours", async () => {
    const text = `Số dư TK VCB 9999999999 +100.000 VND lúc 12:00 07/07/2026. Ref ${ORDER_CODE}`;
    const res = await POST(makeReq({ package_name: "com.VCB", text, title: "VCB", timestamp: 1 }));
    const body = await res.json();
    expect(body.data.reason).toBe("NO_CREDIT_ANCHOR");
    expect(prismaMock.order.findUnique).not.toHaveBeenCalled();
  });

  it("degrades to NO_ORDER_CODE when the memo carries no order code", async () => {
    const text = `Số dư TK VCB ${ACCOUNT} +100.000 VND lúc 12:00 07/07/2026. Ref none`;
    const res = await POST(makeReq({ package_name: "com.VCB", text, title: "VCB", timestamp: 1 }));
    const body = await res.json();
    expect(body.data.reason).toBe("NO_ORDER_CODE");
  });

  it("returns ORDER_NOT_FOUND when the order is not a VietQR order", async () => {
    prismaMock.order.findUnique.mockResolvedValue(order({ provider: "MOMO" }));
    const res = await POST(makeReq(vcbPayload("100.000")));
    expect((await res.json()).data.reason).toBe("ORDER_NOT_FOUND");
  });

  it("returns ALREADY_PAID for an order already applied", async () => {
    prismaMock.order.findUnique.mockResolvedValue(order({ status: "PAID", appliedAt: new Date() }));
    const res = await POST(makeReq(vcbPayload("100.000")));
    expect((await res.json()).data.reason).toBe("ALREADY_PAID");
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("returns ORDER_NOT_PENDING for a canceled order", async () => {
    prismaMock.order.findUnique.mockResolvedValue(order({ status: "CANCELED" }));
    const res = await POST(makeReq(vcbPayload("100.000")));
    expect((await res.json()).data.reason).toBe("ORDER_NOT_PENDING");
  });

  it("logs warn (without PII) and emails admin while keeping ORDER_NOT_PENDING when a canceled order receives payment", async () => {
    process.env.ADMIN_EMAIL = "admin@x.com";
    try {
      prismaMock.order.findUnique.mockResolvedValue(
        order({ status: "CANCELED", planKey: "premium", interval: "MONTH" }),
      );

      const res = await POST(makeReq(vcbPayload("100.000")));
      const body = await res.json();

      expect(res.status).toBe(200);
      expect(body).toEqual({
        success: true,
        data: { matched: false, reason: "ORDER_NOT_PENDING" },
      });
      expect(mockedApply).not.toHaveBeenCalled();
      expect(mockLogEvent).toHaveBeenCalledWith("warn", "payment", expect.any(String), {
        orderCode: ORDER_CODE,
        provider: "VIETQR",
        status: "CANCELED",
      });
      expect(JSON.stringify(mockLogEvent.mock.calls)).not.toContain("b@x.com");
      expect(mockedCanceledEmail).toHaveBeenCalledWith(
        "admin@x.com",
        expect.objectContaining({ orderCode: ORDER_CODE, receivedAmount: 100000 }),
        { name: "Buyer", email: "b@x.com" },
      );
      expect(mockedSendEmail).toHaveBeenCalledOnce();
    } finally {
      process.env.ADMIN_EMAIL = "";
    }
  });

  it("returns matched:false (lost race) when the atomic PENDING→PAID claim updates nothing", async () => {
    prismaMock.order.findUnique.mockResolvedValue(order());
    prismaMock.order.updateMany.mockResolvedValue({ count: 0 });

    const res = await POST(makeReq(vcbPayload("100.000")));
    const body = await res.json();
    expect(body.data).toEqual({ matched: false, reason: "ORDER_NOT_PENDING" });
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("emails the admin on activation, merging into an existing rawPayload object", async () => {
    process.env.ADMIN_EMAIL = "admin@x.com";
    prismaMock.order.findUnique.mockResolvedValue(order({ rawPayload: { seen: true } }));
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(makeReq(vcbPayload("100.000")));
    expect(res.status).toBe(200);
    expect(mockedApply).toHaveBeenCalledOnce();
    expect(mockedSendEmail).toHaveBeenCalledOnce();
    // The prior rawPayload is preserved and augmented, not replaced.
    const updateArg = prismaMock.order.updateMany.mock.calls[0][0];
    expect(updateArg.data.rawPayload).toMatchObject({
      seen: true,
      autoActivatedBy: "vietqr-webhook",
    });
  });

  it("swallows an admin-email failure after a successful activation", async () => {
    process.env.ADMIN_EMAIL = "admin@x.com";
    prismaMock.order.findUnique.mockResolvedValue(order());
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });
    mockedSendEmail.mockRejectedValue(new Error("smtp down"));

    const res = await POST(makeReq(vcbPayload("100.000")));
    expect(res.status).toBe(200);
    expect((await res.json()).data.matched).toBe(true);
  });
});

describe("POST /api/payments/vietqr/webhook — caller IP and log hygiene (D-455 F4 F5)", () => {
  it("keys the rate limit on the last x-forwarded-for entry, not a client-typed first one", async () => {
    await POST(
      makeReq(vcbPayload("100.000"), { ipHeaders: { "x-forwarded-for": "6.6.6.6, 1.2.3.4" } }),
    );

    expect(enforceRateLimit).toHaveBeenCalledWith("1.2.3.4", {
      name: "vietqr-webhook",
      limit: 30,
      windowSec: 60,
    });
  });

  it("prefers cf-connecting-ip for the rate-limit key", async () => {
    await POST(
      makeReq(vcbPayload("100.000"), {
        ipHeaders: { "cf-connecting-ip": "9.9.9.9", "x-forwarded-for": "6.6.6.6, 1.2.3.4" },
      }),
    );

    expect(enforceRateLimit).toHaveBeenCalledWith("9.9.9.9", expect.anything());
  });

  describe("console output never carries the body or the signature", () => {
    // Every console channel a log line can leave by. Structured arguments are serialized
    // (JSON), so an object like { header } shows its value instead of "[object Object]".
    const CHANNELS = ["log", "info", "debug", "warn", "error"] as const;
    let spies: ReturnType<typeof vi.spyOn>[] = [];
    beforeEach(() => {
      spies = CHANNELS.map((channel) => vi.spyOn(console, channel).mockImplementation(() => {}));
    });
    afterEach(() => {
      spies.forEach((spy) => spy.mockRestore());
    });
    const serialize = (arg: unknown): string => {
      if (arg instanceof Error) return `${String(arg)}\n${arg.stack ?? ""}`;
      try {
        return JSON.stringify(arg) ?? String(arg);
      } catch {
        return String(arg);
      }
    };
    const logged = () =>
      spies
        .flatMap((spy) => spy.mock.calls)
        .map((args) => args.map(serialize).join(" "))
        .join("\n");
    const reported = () => JSON.stringify(mockReportError.mock.calls.map((c) => c.map(serialize)));

    it("on a malformed signature header, logs no part of the header value (D-455 R3)", async () => {
      // A malformed header never reaches the HMAC; a debug line in that branch would leak it.
      const header = "garbage-secret-ish-value";
      const res = await POST(makeReq(vcbPayload("100.000"), { header }));
      expect(res.status).toBe(401);

      expect(logged()).not.toContain(header);
      expect(logged()).not.toContain("secret-ish");
      expect(reported()).not.toContain(header);
      expect(reported()).not.toContain("secret-ish");
      expect(JSON.stringify(mockLogEvent.mock.calls)).not.toContain(header);
      expect(JSON.stringify(mockLogEvent.mock.calls)).not.toContain("secret-ish");
    });

    it("on a stale but well-formed signature, logs no signature value", async () => {
      const badV1 = "0".repeat(64);
      await POST(makeReq(vcbPayload("100.000"), { header: `t=9999999999,v1=${badV1}` }));

      expect(logged()).not.toContain(badV1);
      expect(JSON.stringify(mockLogEvent.mock.calls)).not.toContain(badV1);
    });

    it("on a valid signature, logs neither the raw body nor the signature value", async () => {
      const req = makeReq(vcbPayload("100.000"));
      const v1 = req.headers.get("x-lh-signature")!.split("v1=")[1];

      await POST(req);

      expect(logged()).not.toContain(v1);
      expect(logged()).not.toContain("com.VCB");
      expect(logged()).not.toContain(ACCOUNT);
    });
  });
});

describe("POST /api/payments/vietqr/webhook — non-matching notifications log no body text (D-455 R2)", () => {
  // Every 12-character window of the bank text, plus the bare account number.
  const windows = (text: string) =>
    Array.from({ length: Math.max(0, text.length - 11) }, (_, i) => text.slice(i, i + 12));

  it.each([
    [
      "NO_CREDIT_ANCHOR (account not ours)",
      `Số dư TK VCB 9999999999 +100.000 VND lúc 12:00 07/07/2026. Ref NGUYENVAN MEMO 42 ${ORDER_CODE}`,
    ],
    [
      "NO_ORDER_CODE (memo has no order code)",
      `Số dư TK VCB ${ACCOUNT} +100.000 VND lúc 12:00 07/07/2026. Ref NGUYENVAN MEMO 42`,
    ],
  ])("%s logs ids, lengths and outcomes, never a substring of the body", async (_name, text) => {
    await POST(makeReq({ package_name: "com.VCB", text, title: "VCB", timestamp: 1 }));

    const logged = JSON.stringify(mockLogEvent.mock.calls);
    expect(mockLogEvent).toHaveBeenCalled();
    for (const chunk of windows(text)) {
      expect(logged).not.toContain(chunk);
    }
    expect(logged).not.toContain("9999999999");
    expect(logged).not.toContain("NGUYENVAN");
  });
});

describe("POST /api/payments/vietqr/webhook — minimal rawPayload (D-499 #126)", () => {
  it("stores only { amount, orderCode, timestamp } in bankNotification, strips bank text/balance, and keeps prevPayload", async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: "o1",
      orderCode: ORDER_CODE,
      provider: "VIETQR",
      status: "PENDING",
      appliedAt: null,
      amount: 100000,
      rawPayload: { transferContent: ORDER_CODE, createdFrom: "checkout" },
      userId: "u1",
      user: { name: "Buyer", email: "b@x.com" },
    });
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(
      makeReq({
        package_name: "com.VCB",
        text: `${creditText("100.000")} Số dư 87.654.321 VND`,
        title: "VCB",
        timestamp: 1734160000,
      }),
    );

    expect(res.status).toBe(200);
    const call = prismaMock.order.updateMany.mock.calls[0][0];
    const rawPayload = call.data.rawPayload;
    expect(rawPayload.transferContent).toBe(ORDER_CODE);
    expect(rawPayload.createdFrom).toBe("checkout");
    expect(rawPayload.autoActivatedBy).toBe("vietqr-webhook");
    expect(rawPayload.bankNotification).toEqual({
      amount: 100000,
      orderCode: ORDER_CODE,
      timestamp: 1734160000,
    });
    const serialized = JSON.stringify(rawPayload);
    expect(serialized).not.toContain("87.654.321");
    expect(serialized).not.toContain('"text"');
    expect(serialized).not.toContain('"title"');
    expect(serialized).not.toContain('"package_name"');
  });

  it("omits timestamp from bankNotification when absent in the webhook body", async () => {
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

    const res = await POST(
      makeReq({
        package_name: "com.VCB",
        text: creditText("100.000"),
        title: "VCB",
      }),
    );

    expect(res.status).toBe(200);
    const call = prismaMock.order.updateMany.mock.calls[0][0];
    const bankNotification = call.data.rawPayload.bankNotification;
    expect(bankNotification).toEqual({ amount: 100000, orderCode: ORDER_CODE });
    expect("timestamp" in bankNotification).toBe(false);
  });
});
