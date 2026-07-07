import { describe, expect, it, vi } from "vitest";

// config.ts is `server-only` and reads env; stub it with fixed test credentials
// so verifyIpn/verifyReturn resolve a deterministic secret. signature.ts stays real.
vi.mock("./config", () => ({
  vnpayConfig: () => ({ tmnCode: "TMN", hashSecret: "TESTSECRET", payUrl: "https://pay.test" }),
  appBaseUrl: () => "https://app.test",
}));

import { signVnpParams, vnpayProvider } from "./vnpay";

const SECRET = "TESTSECRET";

describe("signVnpParams", () => {
  it("is order-independent (sorts keys before signing) and SHA512 hex", () => {
    const a = signVnpParams({ vnp_Amount: "100", vnp_TxnRef: "T1" }, SECRET);
    const b = signVnpParams({ vnp_TxnRef: "T1", vnp_Amount: "100" }, SECRET);
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{128}$/);
  });

  it("excludes the hash fields and empty values from the signature base", () => {
    const withHash = signVnpParams(
      { vnp_TxnRef: "T1", vnp_SecureHash: "ignored", vnp_SecureHashType: "SHA512", vnp_Extra: "" },
      SECRET,
    );
    const clean = signVnpParams({ vnp_TxnRef: "T1" }, SECRET);
    expect(withHash).toBe(clean);
  });
});

describe("vnpayProvider.verifyIpn", () => {
  it("accepts a correctly-signed success payload and converts amount /100", () => {
    const params: Record<string, string> = {
      vnp_TxnRef: "ORDER123",
      vnp_Amount: "9900000",
      vnp_ResponseCode: "00",
      vnp_TransactionNo: "GW999",
      vnp_TransactionStatus: "00",
    };
    params.vnp_SecureHash = signVnpParams(params, SECRET);

    const r = vnpayProvider.verifyIpn(params);
    expect(r.valid).toBe(true);
    expect(r.success).toBe(true);
    expect(r.orderCode).toBe("ORDER123");
    expect(r.amount).toBe(99000);
    expect(r.gatewayTxnRef).toBe("GW999");
  });

  it("rejects a payload tampered after signing", () => {
    const params: Record<string, string> = {
      vnp_TxnRef: "ORDER123",
      vnp_Amount: "9900000",
      vnp_ResponseCode: "00",
      vnp_TransactionStatus: "00",
    };
    params.vnp_SecureHash = signVnpParams(params, SECRET);
    params.vnp_Amount = "100";
    expect(vnpayProvider.verifyIpn(params).valid).toBe(false);
  });

  it("is valid but not success when the response/status code is not 00", () => {
    const params: Record<string, string> = {
      vnp_TxnRef: "ORDER123",
      vnp_Amount: "9900000",
      vnp_ResponseCode: "24",
      vnp_TransactionStatus: "02",
    };
    params.vnp_SecureHash = signVnpParams(params, SECRET);
    const r = vnpayProvider.verifyIpn(params);
    expect(r.valid).toBe(true);
    expect(r.success).toBe(false);
  });

  it("fails closed when the transaction status is missing", () => {
    const params: Record<string, string> = {
      vnp_TxnRef: "ORDER123",
      vnp_Amount: "9900000",
      vnp_ResponseCode: "00",
    };
    params.vnp_SecureHash = signVnpParams(params, SECRET);
    expect(vnpayProvider.verifyIpn(params).success).toBe(false);
  });
});

describe("vnpayProvider.verifyReturn", () => {
  it("mirrors the IPN validity/success rules", () => {
    const params: Record<string, string> = {
      vnp_TxnRef: "ORDER9",
      vnp_ResponseCode: "00",
      vnp_TransactionStatus: "00",
    };
    params.vnp_SecureHash = signVnpParams(params, SECRET);
    const r = vnpayProvider.verifyReturn(params);
    expect(r.valid).toBe(true);
    expect(r.success).toBe(true);
    expect(r.orderCode).toBe("ORDER9");
  });
});
