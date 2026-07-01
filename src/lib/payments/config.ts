import "server-only";

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name} environment variable.`);
  return v;
}

export function vnpayConfig() {
  return {
    tmnCode: req("VNPAY_TMN_CODE"),
    hashSecret: req("VNPAY_HASH_SECRET"),
    payUrl: req("VNPAY_PAY_URL"),
  };
}

export function momoConfig() {
  return {
    partnerCode: req("MOMO_PARTNER_CODE"),
    accessKey: req("MOMO_ACCESS_KEY"),
    secretKey: req("MOMO_SECRET_KEY"),
    endpoint: req("MOMO_ENDPOINT"),
  };
}
