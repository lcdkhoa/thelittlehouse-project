import crypto from "node:crypto";
import { vnpayConfig } from "./config";
import { safeEqualHex } from "./signature";
import type {
  CreatePaymentCtx,
  IpnResult,
  OrderForPayment,
  PaymentProvider,
  ReturnResult,
} from "./types";

/** Sort keys, build `k=urlencode(v)&…`, HMAC-SHA512 hex. VNPay's canonical scheme. */
export function signVnpParams(params: Record<string, string>, secret: string): string {
  const signData = Object.keys(params)
    .filter((k) => k !== "vnp_SecureHash" && k !== "vnp_SecureHashType" && params[k] !== "")
    .sort()
    .map((k) => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, "+")}`)
    .join("&");
  return crypto.createHmac("sha512", secret).update(Buffer.from(signData, "utf-8")).digest("hex");
}

function isSuccess(p: Record<string, string>): boolean {
  // Fail closed: a missing transaction status must NOT be treated as success.
  return p.vnp_ResponseCode === "00" && p.vnp_TransactionStatus === "00";
}

export const vnpayProvider: PaymentProvider = {
  name: "VNPAY",

  async createPayment(order: OrderForPayment, ctx: CreatePaymentCtx) {
    const { tmnCode, hashSecret, payUrl } = vnpayConfig();
    // VNPay expects vnp_CreateDate in GMT+7 (Asia/Ho_Chi_Minh). Deriving it from
    // the server local time breaks on UTC hosts (Vercel) — the timestamp would
    // be 7h off and can trip VNPay's create-date validation. Shift explicitly.
    const gmt7 = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    const ts =
      `${gmt7.getUTCFullYear()}${pad(gmt7.getUTCMonth() + 1)}${pad(gmt7.getUTCDate())}` +
      `${pad(gmt7.getUTCHours())}${pad(gmt7.getUTCMinutes())}${pad(gmt7.getUTCSeconds())}`;

    const params: Record<string, string> = {
      vnp_Version: "2.1.0",
      vnp_Command: "pay",
      vnp_TmnCode: tmnCode,
      vnp_Amount: String(order.amount * 100), // VNPay expects amount ×100
      vnp_CurrCode: "VND",
      vnp_TxnRef: order.orderCode,
      vnp_OrderInfo: `Thanh toan goi ${order.planKey} ${order.interval}`,
      vnp_OrderType: "other",
      vnp_Locale: "vn",
      vnp_ReturnUrl: ctx.returnUrl,
      vnp_IpAddr: ctx.clientIp,
      vnp_CreateDate: ts,
    };
    params.vnp_SecureHash = signVnpParams(params, hashSecret);
    const query = Object.keys(params)
      .sort()
      .map((k) => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, "+")}`)
      .join("&");
    return { redirectUrl: `${payUrl}?${query}` };
  },

  verifyIpn(params: Record<string, string>): IpnResult {
    const { hashSecret } = vnpayConfig();
    const valid = safeEqualHex(params.vnp_SecureHash ?? "", signVnpParams(params, hashSecret));
    return {
      valid,
      orderCode: params.vnp_TxnRef ?? "",
      gatewayTxnRef: params.vnp_TransactionNo ?? "",
      amount: Number(params.vnp_Amount ?? "0") / 100,
      success: valid && isSuccess(params),
      raw: params,
    };
  },

  verifyReturn(params: Record<string, string>): ReturnResult {
    const { hashSecret } = vnpayConfig();
    const valid = safeEqualHex(params.vnp_SecureHash ?? "", signVnpParams(params, hashSecret));
    return { valid, orderCode: params.vnp_TxnRef ?? "", success: valid && isSuccess(params) };
  },
};
