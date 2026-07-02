import {
  PaymentProvider,
  CreatePaymentCtx,
  IpnResult,
  ReturnResult,
  OrderForPayment,
} from "./types";

export const vietqrProvider: PaymentProvider = {
  name: "VIETQR",
  async createPayment(order: OrderForPayment, _ctx: CreatePaymentCtx) {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    return {
      redirectUrl: `${appUrl}/order?id=${order.orderCode}`,
    };
  },
  verifyIpn(_params: Record<string, string>): IpnResult {
    return {
      valid: false,
      orderCode: "",
      gatewayTxnRef: "",
      amount: 0,
      success: false,
      raw: {},
    };
  },
  verifyReturn(_params: Record<string, string>): ReturnResult {
    return {
      valid: false,
      orderCode: "",
      success: false,
    };
  },
};
