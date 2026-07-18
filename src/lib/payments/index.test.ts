import { describe, expect, it } from "vitest";
import { getProvider } from "./index";
import type { PaymentProviderName } from "./types";

describe("getProvider", () => {
  it("returns a provider for every known name", () => {
    for (const name of ["MOMO", "VNPAY", "VIETQR"] as PaymentProviderName[]) {
      const p = getProvider(name);
      expect(p).toBeDefined();
      expect(p.name).toBe(name);
    }
  });

  it("throws for an unknown provider name", () => {
    // cast past the type guard to hit the runtime fallback branch
    expect(() => getProvider("PAYPAL" as PaymentProviderName)).toThrow(
      /Unknown payment provider: PAYPAL/,
    );
  });
});
