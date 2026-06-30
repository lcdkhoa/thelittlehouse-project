export type PaymentProviderName = "MOMO" | "VNPAY";

export interface CreatePaymentCtx {
  returnUrl: string;
  ipnUrl: string;
  clientIp: string;
}

export interface IpnResult {
  valid: boolean;          // signature verified
  orderCode: string;       // our Order.orderCode
  gatewayTxnRef: string;   // gateway's txn id
  amount: number;          // VND
  success: boolean;        // gateway reports payment success
  raw: Record<string, string>;
}

export interface ReturnResult {
  valid: boolean;
  orderCode: string;
  success: boolean;
}

export interface OrderForPayment {
  orderCode: string;
  amount: number;          // VND
  planKey: string;
  interval: string;
}

export interface PaymentProvider {
  name: PaymentProviderName;
  createPayment(order: OrderForPayment, ctx: CreatePaymentCtx): Promise<{ redirectUrl: string }>;
  verifyIpn(params: Record<string, string>): IpnResult;
  verifyReturn(params: Record<string, string>): ReturnResult;
}
