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

  it("defaults missing txnRef/txnNo/amount on an unsigned payload", () => {
    const r = vnpayProvider.verifyIpn({});
    expect(r.valid).toBe(false);
    expect(r.success).toBe(false);
    expect(r.orderCode).toBe("");
    expect(r.gatewayTxnRef).toBe("");
    expect(r.amount).toBe(0);
  });
});

describe("vnpayProvider.createPayment", () => {
  const order = { orderCode: "ORDER123", planKey: "premium", interval: "MONTH", amount: 99000 };
  const ctx = { returnUrl: "https://app.test/order", clientIp: "1.2.3.4" };

  it("builds a redirect URL with amount x100, a well-formed signature, and the client IP", async () => {
    const { redirectUrl } = await vnpayProvider.createPayment(order as never, ctx as never);
    expect(redirectUrl.startsWith("https://pay.test?")).toBe(true);
    const query = new URLSearchParams(redirectUrl.split("?")[1].replace(/\+/g, "%20"));
    expect(query.get("vnp_Amount")).toBe("9900000"); // VNPay expects amount x100
    expect(query.get("vnp_TxnRef")).toBe("ORDER123");
    expect(query.get("vnp_IpAddr")).toBe("1.2.3.4");
    expect(query.get("vnp_SecureHash")).toMatch(/^[0-9a-f]{128}$/);
    // vnp_CreateDate must be a 14-digit yyyyMMddHHmmss timestamp.
    expect(query.get("vnp_CreateDate")).toMatch(/^\d{14}$/);
  });

  it("signs the built params consistently, so verifyReturn on the same query accepts it", async () => {
    // Round-trip: the query string createPayment emits must itself verify, since
    // VNPay redirects the learner back with (a subset of) these exact params.
    const { redirectUrl } = await vnpayProvider.createPayment(order as never, ctx as never);
    const params = Object.fromEntries(
      new URLSearchParams(redirectUrl.split("?")[1].replace(/\+/g, "%20")),
    );
    const recomputed = signVnpParams(params, SECRET);
    expect(params.vnp_SecureHash).toBe(recomputed);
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

  it("defaults a missing txnRef to empty on an unsigned payload", () => {
    const r = vnpayProvider.verifyReturn({});
    expect(r.valid).toBe(false);
    expect(r.success).toBe(false);
    expect(r.orderCode).toBe("");
  });
});
