import "server-only";

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name} environment variable.`);
  return v;
}

/**
 * Public base URL for payment redirect/return links. Falls back to localhost
 * only outside production; in production a missing var is a misconfiguration we
 * must not silently paper over with a localhost link.
 */
export function appBaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL;
  if (url) return url;
  if (process.env.NODE_ENV === "production") {
    throw new Error("Missing NEXT_PUBLIC_APP_URL environment variable.");
  }
  return "http://localhost:3000";
}

export function vnpayConfig() {
  return {
    tmnCode: req("VNPAY_TMN_CODE"),
    hashSecret: req("VNPAY_HASH_SECRET"),
    payUrl: req("VNPAY_PAY_URL"),
  };
}

export function isGatewayEnabled(name: "MOMO" | "VNPAY"): boolean {
  const raw = process.env.PAYMENT_GATEWAYS_ENABLED;
  if (!raw) return false;
  const enabled = raw
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  return enabled.includes(name);
}

export function momoConfig() {
  return {
    partnerCode: req("MOMO_PARTNER_CODE"),
    accessKey: req("MOMO_ACCESS_KEY"),
    secretKey: req("MOMO_SECRET_KEY"),
    endpoint: req("MOMO_ENDPOINT"),
  };
}
