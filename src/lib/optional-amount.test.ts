import { describe, expect, it } from "vitest";
import { optionalAmountOrNull } from "./optional-amount";

/**
 * optionalAmountOrNull — empty and 0 both mean "no limit / no minimum".
 * Regression for the discount minOrderAmount=0 toast-only bug.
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

  it("returns null for non-finite input", () => {
    expect(optionalAmountOrNull("abc")).toBeNull();
  });
});
