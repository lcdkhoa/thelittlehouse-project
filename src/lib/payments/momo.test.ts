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
});
