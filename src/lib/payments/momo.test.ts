import { describe, expect, it, vi } from "vitest";

// See vnpay.test.ts — config.ts is server-only; stub with fixed test credentials.
vi.mock("./config", () => ({
  momoConfig: () => ({
    partnerCode: "MOMOTEST",
    accessKey: "ACCESSKEY",
    secretKey: "SECRETKEY",
    endpoint: "https://momo.test/create",
  }),
  appBaseUrl: () => "https://app.test",
}));

import { buildIpnSignatureBase, momoProvider, signMomo } from "./momo";

const ACCESS = "ACCESSKEY";
const SECRET = "SECRETKEY";

function successPayload(): Record<string, string> {
  return {
    partnerCode: "MOMOTEST",
    orderId: "ORDER123",
    requestId: "REQ1",
    amount: "99000",
    orderInfo: "goi premium",
    orderType: "momo_wallet",
    transId: "MT777",
    resultCode: "0",
    message: "ok",
    payType: "qr",
    responseTime: "1700000000000",
    extraData: "",
  };
}

describe("signMomo", () => {
  it("is HMAC-SHA256 hex", () => {
    expect(signMomo("amount=99000&orderId=O1", SECRET)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("buildIpnSignatureBase", () => {
  it("emits MoMo's fixed field order with the access key first", () => {
    const base = buildIpnSignatureBase(successPayload(), ACCESS);
    expect(base.startsWith("accessKey=ACCESSKEY&amount=99000&extraData=")).toBe(true);
    expect(base).toContain("&orderId=ORDER123&");
    expect(base.endsWith("&transId=MT777")).toBe(true);
  });

  it("falls each missing field back to an empty value", () => {
    const base = buildIpnSignatureBase({}, ACCESS);
    expect(base).toBe(
      "accessKey=ACCESSKEY&amount=&extraData=&message=&orderId=&orderInfo=&orderType=" +
        "&partnerCode=&payType=&requestId=&responseTime=&resultCode=&transId=",
    );
  });
});

describe("momoProvider.verifyIpn", () => {
  it("accepts a correctly-signed success payload (resultCode 0)", () => {
    const p = successPayload();
    p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
    const r = momoProvider.verifyIpn(p);
    expect(r.valid).toBe(true);
    expect(r.success).toBe(true);
    expect(r.orderCode).toBe("ORDER123");
    expect(r.amount).toBe(99000);
    expect(r.gatewayTxnRef).toBe("MT777");
  });

  it("rejects a tampered amount", () => {
    const p = successPayload();
    p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
    p.amount = "1";
    expect(momoProvider.verifyIpn(p).valid).toBe(false);
  });

  it("is valid but not success for a nonzero resultCode", () => {
    const p = successPayload();
    p.resultCode = "1006";
    p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
    const r = momoProvider.verifyIpn(p);
    expect(r.valid).toBe(true);
    expect(r.success).toBe(false);
  });

  it("defaults missing fields (empty order/txn, amount 0) on an unsigned payload", () => {
    const r = momoProvider.verifyIpn({});
    expect(r.valid).toBe(false);
    expect(r.success).toBe(false);
    expect(r.orderCode).toBe("");
    expect(r.gatewayTxnRef).toBe("");
    expect(r.amount).toBe(0);
  });
});

describe("momoProvider.verifyReturn", () => {
  it("mirrors the IPN validity/success rules", () => {
    const p = successPayload();
    p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
    const r = momoProvider.verifyReturn(p);
    expect(r.valid).toBe(true);
    expect(r.success).toBe(true);
    expect(r.orderCode).toBe("ORDER123");
  });

  it("rejects a tampered resultCode even with a valid signature over the original payload", () => {
    // Signature is computed BEFORE tampering; a client that flips resultCode
    // client-side after the redirect must never read as a paid success.
    const p = successPayload();
    p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
    p.resultCode = "1006";
    const r = momoProvider.verifyReturn(p);
    expect(r.valid).toBe(false);
    expect(r.success).toBe(false);
  });

  it("defaults missing orderId/signature on an unsigned payload", () => {
    const r = momoProvider.verifyReturn({});
    expect(r.valid).toBe(false);
    expect(r.success).toBe(false);
    expect(r.orderCode).toBe("");
  });
});

describe("momoProvider.createPayment", () => {
  const order = { orderCode: "ORDER123", planKey: "premium", interval: "MONTH", amount: 99000 };
  const ctx = {
    ipnUrl: "https://app.test/api/payments/MOMO/ipn",
    returnUrl: "https://app.test/order",
  };

  it("returns the gateway payUrl as redirectUrl on success", async () => {
    const fetchMock = vi.fn(async () => ({
      json: async () => ({ payUrl: "https://momo.test/pay/abc123" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const result = await momoProvider.createPayment(order as never, ctx);
      expect(result).toEqual({ redirectUrl: "https://momo.test/pay/abc123" });
      // Sanity-check the outbound request shape: JSON POST carrying a signature.
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("https://momo.test/create");
      const body = JSON.parse((init as RequestInit).body as string);
      expect(body.orderId).toBe("ORDER123");
      expect(body.amount).toBe("99000");
      expect(body.signature).toMatch(/^[0-9a-f]{64}$/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("throws with the gateway's message when payUrl is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ json: async () => ({ message: "Invalid partner signature" }) })),
    );
    try {
      await expect(momoProvider.createPayment(order as never, ctx)).rejects.toThrow(
        "MoMo create failed: Invalid partner signature",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("falls back to a generic message when the gateway response carries neither payUrl nor message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ json: async () => ({}) })),
    );
    try {
      await expect(momoProvider.createPayment(order as never, ctx)).rejects.toThrow(
        "MoMo create failed: no payUrl",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
