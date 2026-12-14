import type { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

/**
 * Tests for GET|POST /api/payments/[provider]/ipn. The provider adapter's
 * `verifyIpn` is mocked to control signature validity/success so we never craft
 * real gateway signatures; `applySubscriptionForOrder` and the session-cache
 * refresh are mocked to observe fulfillment. The `$transaction` mock runs the
 * callback with the prisma mock (see test/prisma-mock.ts).
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/payments", () => ({ getProvider: vi.fn() }));
vi.mock("@/lib/subscription", () => ({ applySubscriptionForOrder: vi.fn() }));
vi.mock("@/lib/session-cache", () => ({ refreshUserSessionCache: vi.fn() }));

const { mockLogEvent } = vi.hoisted(() => ({ mockLogEvent: vi.fn() }));
vi.mock("@/lib/observability", () => ({ logEvent: mockLogEvent, reportError: vi.fn() }));

import { GET, POST } from "./route";
import { getProvider } from "@/lib/payments";
import { applySubscriptionForOrder } from "@/lib/subscription";
import { refreshUserSessionCache } from "@/lib/session-cache";

const mockedGetProvider = vi.mocked(getProvider);
const mockedApply = vi.mocked(applySubscriptionForOrder);
const mockedRefresh = vi.mocked(refreshUserSessionCache);

function makeGetReq(query: Record<string, string>): NextRequest {
  const url = new URL("http://x/api/payments/vnpay/ipn");
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return { method: "GET", headers: new Headers(), nextUrl: url } as unknown as NextRequest;
}

function makePostReq(body: unknown): NextRequest {
  return {
    method: "POST",
    headers: new Headers(),
    json: async () => body,
  } as unknown as NextRequest;
}

function params(provider: string) {
  return { params: Promise.resolve({ provider }) };
}

/** Arm the mocked provider's verifyIpn result. */
function armVerify(result: unknown) {
  mockedGetProvider.mockReturnValue({ verifyIpn: vi.fn().mockReturnValue(result) } as never);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  vi.stubEnv("PAYMENT_GATEWAYS_ENABLED", "MOMO,VNPAY");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("disabled gateways (default)", () => {
  it("returns plain 404 for GET (VNPay) and POST (MoMo) without verifyIpn, DB lookup, or logEvent", async () => {
    vi.stubEnv("PAYMENT_GATEWAYS_ENABLED", "");

    const vnpRes = await GET(makeGetReq({ vnp_TxnRef: "OC1" }), params("vnpay"));
    expect(vnpRes.status).toBe(404);
    expect(await vnpRes.json()).toEqual({ success: false, error: "Not found" });

    const momoRes = await POST(makePostReq({ orderId: "OC1" }), params("momo"));
    expect(momoRes.status).toBe(404);
    expect(await momoRes.json()).toEqual({ success: false, error: "Not found" });

    expect(mockedGetProvider).not.toHaveBeenCalled();
    expect(prismaMock.order.findUnique).not.toHaveBeenCalled();
    expect(mockLogEvent).not.toHaveBeenCalled();
  });
});

describe("VNPay IPN (GET)", () => {
  const validIpn = {
    valid: true,
    orderCode: "OC1",
    amount: 100000,
    success: true,
    gatewayTxnRef: "gw-1",
    raw: {},
  };

  it("marks the order PAID and grants the tier within a transaction", async () => {
    armVerify(validIpn);
    prismaMock.order.findUnique.mockResolvedValue({
      id: "o1",
      orderCode: "OC1",
      amount: 100000,
      provider: "VNPAY",
      status: "PENDING",
      appliedAt: null,
      userId: "u1",
    });
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });

    const res = await GET(makeGetReq({ vnp_TxnRef: "OC1" }), params("vnpay"));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ RspCode: "00", Message: "Confirm success" });
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "PAID" }) }),
    );
    // Assert only the order id — the 2nd arg is the prisma proxy (the tx client),
    // and deep-comparing Vitest against that catch-all Proxy trips its equality
    // checker on Symbol.iterator. Check the transaction client is passed instead.
    expect(mockedApply).toHaveBeenCalledOnce();
    expect(mockedApply.mock.calls[0][0]).toBe("o1");
    expect(mockLogEvent).toHaveBeenCalledWith("info", "payment", "VNPAY order activated", {
      orderCode: "OC1",
      amount: 100000,
    });
    expect(mockedApply.mock.calls[0][1]).toBe(prismaMock);
    expect(mockedRefresh).toHaveBeenCalledWith("u1");
  });

  it("rejects an invalid signature and does not fulfill", async () => {
    armVerify({ ...validIpn, valid: false });

    const res = await GET(makeGetReq({ vnp_TxnRef: "OC1" }), params("vnpay"));
    const body = await res.json();

    expect(body).toEqual({ RspCode: "97", Message: "Invalid signature" });
    expect(mockLogEvent).toHaveBeenCalledWith("warn", "payment", "VNPAY invalid signature", {
      provider: "VNPAY",
    });
    expect(prismaMock.order.findUnique).not.toHaveBeenCalled();
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("returns RspCode 01 when the order is unknown", async () => {
    armVerify(validIpn);
    prismaMock.order.findUnique.mockResolvedValue(null);

    const res = await GET(makeGetReq({ vnp_TxnRef: "OC1" }), params("vnpay"));
    const body = await res.json();

    expect(body).toEqual({ RspCode: "01", Message: "Order not found" });
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("returns RspCode 04 on an amount mismatch (anti-tamper)", async () => {
    armVerify(validIpn);
    prismaMock.order.findUnique.mockResolvedValue({
      id: "o1",
      amount: 999,
      provider: "VNPAY",
      status: "PENDING",
      appliedAt: null,
      userId: "u1",
    });

    const res = await GET(makeGetReq({ vnp_TxnRef: "OC1" }), params("vnpay"));
    const body = await res.json();

    expect(body).toEqual({ RspCode: "04", Message: "Invalid amount or provider" });
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("is idempotent: an already-PAID order returns RspCode 02", async () => {
    armVerify(validIpn);
    prismaMock.order.findUnique.mockResolvedValue({
      id: "o1",
      amount: 100000,
      provider: "VNPAY",
      status: "PAID",
      appliedAt: new Date(),
      userId: "u1",
    });

    const res = await GET(makeGetReq({ vnp_TxnRef: "OC1" }), params("vnpay"));
    const body = await res.json();

    expect(body).toEqual({ RspCode: "02", Message: "Order already confirmed" });
    expect(prismaMock.order.updateMany).not.toHaveBeenCalled();
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("marks the order FAILED when the gateway reports a failed payment", async () => {
    armVerify({ ...validIpn, success: false });
    prismaMock.order.findUnique.mockResolvedValue({
      id: "o1",
      amount: 100000,
      provider: "VNPAY",
      status: "PENDING",
      appliedAt: null,
      userId: "u1",
    });
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });

    const res = await GET(makeGetReq({ vnp_TxnRef: "OC1" }), params("vnpay"));
    const body = await res.json();

    expect(body).toEqual({ RspCode: "00", Message: "Confirm success" });
    expect(prismaMock.order.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) }),
    );
    expect(mockedApply).not.toHaveBeenCalled();
  });
});

describe("MoMo IPN (POST)", () => {
  it("returns 204 (no VNPay ack body) on a valid success callback", async () => {
    armVerify({
      valid: true,
      orderCode: "OC1",
      amount: 100000,
      success: true,
      gatewayTxnRef: "gw-1",
      raw: {},
    });
    prismaMock.order.findUnique.mockResolvedValue({
      id: "o1",
      amount: 100000,
      provider: "MOMO",
      status: "PENDING",
      appliedAt: null,
      userId: "u1",
    });
    prismaMock.order.updateMany.mockResolvedValue({ count: 1 });

    const res = await POST(makePostReq({ orderId: "OC1" }), params("momo"));

    expect(res.status).toBe(204);
    expect(mockedApply).toHaveBeenCalledOnce();
  });

  it("returns HTTP 400 for a MoMo invalid signature", async () => {
    armVerify({
      valid: false,
      orderCode: "OC1",
      amount: 0,
      success: false,
      gatewayTxnRef: "",
      raw: {},
    });

    const res = await POST(makePostReq({ orderId: "OC1" }), params("momo"));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "Invalid signature" });
    expect(mockedApply).not.toHaveBeenCalled();
  });

  it("logs a warn event without PII and keeps gateway ack when claim finds count=0 on a CANCELED order", async () => {
    armVerify({
      valid: true,
      orderCode: "OC-CANCELED",
      amount: 100000,
      success: true,
      gatewayTxnRef: "gw-2",
      raw: {},
    });
    prismaMock.order.findUnique.mockResolvedValue({
      id: "o-canceled",
      orderCode: "OC-CANCELED",
      amount: 100000,
      provider: "MOMO",
      status: "CANCELED",
      appliedAt: null,
      userId: "u1",
    });
    prismaMock.order.updateMany.mockResolvedValue({ count: 0 });

    const res = await POST(makePostReq({ orderId: "OC-CANCELED" }), params("momo"));

    expect(res.status).toBe(204);
    expect(mockedApply).not.toHaveBeenCalled();
    expect(mockedRefresh).not.toHaveBeenCalled();
    expect(mockLogEvent).toHaveBeenCalledWith("warn", "payment", expect.any(String), {
      orderCode: "OC-CANCELED",
      provider: "MOMO",
      status: "CANCELED",
    });
  });
});

describe("Unknown provider", () => {
  it("returns 400 for a provider that is not MoMo/VNPay", async () => {
    const res = await GET(makeGetReq({}), params("stripe"));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "Invalid provider" });
  });
});
