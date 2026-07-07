import { afterEach, describe, expect, it, vi } from "vitest";
import { vietqrProvider } from "./vietqr";
import type { CreatePaymentCtx, OrderForPayment } from "./types";

// VietQR is a manual, admin-confirmed transfer (D-114): createPayment just
// points the user at the internal /order page and the verify* methods are inert.

afterEach(() => {
  vi.unstubAllEnvs();
});

const order: OrderForPayment = {
  orderCode: "ORD-123",
  amount: 199000,
  planKey: "premium",
  interval: "MONTH",
};

const ctx: CreatePaymentCtx = {
  returnUrl: "https://x/return",
  ipnUrl: "https://x/ipn",
  clientIp: "1.2.3.4",
};

describe("vietqrProvider", () => {
  it("is named VIETQR", () => {
    expect(vietqrProvider.name).toBe("VIETQR");
  });

  it("createPayment redirects to the internal /order page with the order code", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.com");
    const res = await vietqrProvider.createPayment(order, ctx);
    expect(res).toEqual({ redirectUrl: "https://app.example.com/order?id=ORD-123" });
  });

  it("createPayment uses the localhost base URL fallback outside production", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("NODE_ENV", "development");
    const res = await vietqrProvider.createPayment(order, ctx);
    expect(res.redirectUrl).toBe("http://localhost:3000/order?id=ORD-123");
  });

  it("verifyIpn is inert (never valid / never success)", () => {
    expect(vietqrProvider.verifyIpn({ any: "thing" })).toEqual({
      valid: false,
      orderCode: "",
      gatewayTxnRef: "",
      amount: 0,
      success: false,
      raw: {},
    });
  });

  it("verifyReturn is inert (never valid / never success)", () => {
    expect(vietqrProvider.verifyReturn({ any: "thing" })).toEqual({
      valid: false,
      orderCode: "",
      success: false,
    });
  });
});
