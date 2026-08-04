import { describe, expect, it } from "vitest";
import { isInvalidOptionalAmount, optionalAmountOrNull } from "./optional-amount";

/**
 * optionalAmountOrNull — empty and 0 both mean "no limit / no minimum".
 * Regression for the discount minOrderAmount=0 toast-only bug.
 * Non-numeric input must NOT silently become null (unlimited).
 */

describe("optionalAmountOrNull", () => {
  it("returns null for blank input", () => {
    expect(optionalAmountOrNull("")).toBeNull();
    expect(optionalAmountOrNull("   ")).toBeNull();
  });

  it("returns null for 0 (same intent as blank)", () => {
    expect(optionalAmountOrNull("0")).toBeNull();
    expect(optionalAmountOrNull("00")).toBeNull();
  });

  it("returns the number for positive amounts", () => {
    expect(optionalAmountOrNull("1")).toBe(1);
    expect(optionalAmountOrNull("20000")).toBe(20000);
  });

  it("returns NaN for non-numeric input (caller must show a field error)", () => {
    expect(Number.isNaN(optionalAmountOrNull("abc"))).toBe(true);
    expect(Number.isNaN(optionalAmountOrNull("12x"))).toBe(true);
    expect(isInvalidOptionalAmount(optionalAmountOrNull("abc"))).toBe(true);
  });

  it("isInvalidOptionalAmount is false for null and finite numbers", () => {
    expect(isInvalidOptionalAmount(null)).toBe(false);
    expect(isInvalidOptionalAmount(10)).toBe(false);
  });
});
