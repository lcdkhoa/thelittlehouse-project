import { afterEach, describe, expect, it, vi } from "vitest";
import { appBaseUrl, momoConfig, vnpayConfig } from "./config";

// `config.ts` derives values purely from process.env. We drive each branch by
// stubbing env vars and asserting resolution / the "missing var" throws.
// (`server-only` is aliased to an empty stub in vitest.config.ts.)

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("appBaseUrl", () => {
  it("returns NEXT_PUBLIC_APP_URL when set", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example.com");
    expect(appBaseUrl()).toBe("https://app.example.com");
  });

  it("falls back to localhost outside production when unset", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(appBaseUrl()).toBe("http://localhost:3000");
  });

  it("throws in production when unset", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => appBaseUrl()).toThrow(/NEXT_PUBLIC_APP_URL/);
  });
});

describe("vnpayConfig", () => {
  it("resolves all three fields from env", () => {
    vi.stubEnv("VNPAY_TMN_CODE", "TMN");
    vi.stubEnv("VNPAY_HASH_SECRET", "SECRET");
    vi.stubEnv("VNPAY_PAY_URL", "https://vnp/pay");
    expect(vnpayConfig()).toEqual({
      tmnCode: "TMN",
      hashSecret: "SECRET",
      payUrl: "https://vnp/pay",
    });
  });

  it("throws naming the first missing var", () => {
    vi.stubEnv("VNPAY_TMN_CODE", "");
    vi.stubEnv("VNPAY_HASH_SECRET", "SECRET");
    vi.stubEnv("VNPAY_PAY_URL", "https://vnp/pay");
    expect(() => vnpayConfig()).toThrow(/VNPAY_TMN_CODE/);
  });
});

describe("momoConfig", () => {
  it("resolves all four fields from env", () => {
    vi.stubEnv("MOMO_PARTNER_CODE", "P");
    vi.stubEnv("MOMO_ACCESS_KEY", "A");
    vi.stubEnv("MOMO_SECRET_KEY", "S");
    vi.stubEnv("MOMO_ENDPOINT", "https://momo/api");
    expect(momoConfig()).toEqual({
      partnerCode: "P",
      accessKey: "A",
      secretKey: "S",
      endpoint: "https://momo/api",
    });
  });

  it("throws naming a missing var", () => {
    vi.stubEnv("MOMO_PARTNER_CODE", "P");
    vi.stubEnv("MOMO_ACCESS_KEY", "A");
    vi.stubEnv("MOMO_SECRET_KEY", "S");
    vi.stubEnv("MOMO_ENDPOINT", "");
    expect(() => momoConfig()).toThrow(/MOMO_ENDPOINT/);
  });
});
