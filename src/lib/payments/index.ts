import { momoProvider } from "./momo";
import { vnpayProvider } from "./vnpay";
import { vietqrProvider } from "./vietqr";
import type { PaymentProvider, PaymentProviderName } from "./types";

export * from "./types";

const PROVIDERS: Record<PaymentProviderName, PaymentProvider> = {
  MOMO: momoProvider,
  VNPAY: vnpayProvider,
  VIETQR: vietqrProvider,
};

export function getProvider(name: PaymentProviderName): PaymentProvider {
  const p = PROVIDERS[name];
  if (!p) throw new Error(`Unknown payment provider: ${name}`);
  return p;
}
