import crypto from "node:crypto";
import { momoConfig } from "./config";
import { safeEqualHex } from "./signature";
import type {
  CreatePaymentCtx,
  IpnResult,
  OrderForPayment,
  PaymentProvider,
  ReturnResult,
} from "./types";

/** HMAC-SHA256 hex over a raw `key=value&…` string. */
export function signMomo(raw: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(raw).digest("hex");
}

/** MoMo's IPN signature base: fixed field order per MoMo AIO docs. */
export function buildIpnSignatureBase(p: Record<string, string>, accessKey: string): string {
  return (
    `accessKey=${accessKey}` +
    `&amount=${p.amount ?? ""}` +
    `&extraData=${p.extraData ?? ""}` +
    `&message=${p.message ?? ""}` +
    `&orderId=${p.orderId ?? ""}` +
    `&orderInfo=${p.orderInfo ?? ""}` +
    `&orderType=${p.orderType ?? ""}` +
    `&partnerCode=${p.partnerCode ?? ""}` +
    `&payType=${p.payType ?? ""}` +
    `&requestId=${p.requestId ?? ""}` +
    `&responseTime=${p.responseTime ?? ""}` +
    `&resultCode=${p.resultCode ?? ""}` +
    `&transId=${p.transId ?? ""}`
  );
}

export const momoProvider: PaymentProvider = {
  name: "MOMO",

  async createPayment(order: OrderForPayment, ctx: CreatePaymentCtx) {
    const { partnerCode, accessKey, secretKey, endpoint } = momoConfig();
    const requestId = `${order.orderCode}-${Date.now()}`;
    const orderInfo = `Thanh toan goi ${order.planKey} ${order.interval}`;
    const requestType = "captureWallet";
    const extraData = "";
    // Create-request signature base: fixed field order per MoMo AIO docs.
    const raw =
      `accessKey=${accessKey}&amount=${order.amount}&extraData=${extraData}` +
      `&ipnUrl=${ctx.ipnUrl}&orderId=${order.orderCode}&orderInfo=${orderInfo}` +
      `&partnerCode=${partnerCode}&redirectUrl=${ctx.returnUrl}` +
      `&requestId=${requestId}&requestType=${requestType}`;
    const signature = signMomo(raw, secretKey);

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partnerCode,
        accessKey,
        requestId,
        amount: String(order.amount),
        orderId: order.orderCode,
        orderInfo,
        redirectUrl: ctx.returnUrl,
        ipnUrl: ctx.ipnUrl,
        extraData,
        requestType,
        signature,
        lang: "vi",
      }),
    });
    const data = (await res.json()) as { payUrl?: string; message?: string };
    if (!data.payUrl) throw new Error(`MoMo create failed: ${data.message ?? "no payUrl"}`);
    return { redirectUrl: data.payUrl };
  },

  verifyIpn(params: Record<string, string>): IpnResult {
    const { accessKey, secretKey } = momoConfig();
    const expected = signMomo(buildIpnSignatureBase(params, accessKey), secretKey);
    const valid = safeEqualHex(params.signature ?? "", expected);
    return {
      valid,
      orderCode: params.orderId ?? "",
      gatewayTxnRef: params.transId ?? "",
      amount: Number(params.amount ?? "0"),
      success: valid && params.resultCode === "0",
      raw: params,
    };
  },

  verifyReturn(params: Record<string, string>): ReturnResult {
    const { accessKey, secretKey } = momoConfig();
    const valid = safeEqualHex(
      params.signature ?? "",
      signMomo(buildIpnSignatureBase(params, accessKey), secretKey),
    );
    return { valid, orderCode: params.orderId ?? "", success: valid && params.resultCode === "0" };
  },
};
