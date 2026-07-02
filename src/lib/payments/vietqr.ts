import "server-only";
import { appBaseUrl } from "./config";
import type {
  CreatePaymentCtx,
  IpnResult,
  OrderForPayment,
  PaymentProvider,
  ReturnResult,
} from "./types";

// VietQR is a manual bank transfer confirmed by an admin (D-114): there is no
// gateway callback, so createPayment just points the user at the internal
// /order page and the verify* methods are inert (the IPN route rejects VIETQR
// before ever calling them).
export const vietqrProvider: PaymentProvider = {
  name: "VIETQR",
  async createPayment(order: OrderForPayment, _ctx: CreatePaymentCtx) {
    return {
      redirectUrl: `${appBaseUrl()}/order?id=${order.orderCode}`,
    };
  },
  verifyIpn(_params: Record<string, string>): IpnResult {
    return { valid: false, orderCode: "", gatewayTxnRef: "", amount: 0, success: false, raw: {} };
  },
  verifyReturn(_params: Record<string, string>): ReturnResult {
    return { valid: false, orderCode: "", success: false };
  },
};
