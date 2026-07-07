import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { safeEqualHex } from "./signature";

describe("safeEqualHex", () => {
  const hex = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

  it("returns true for identical hex strings", () => {
    const a = hex("payload");
    expect(safeEqualHex(a, a)).toBe(true);
  });

  it("returns false for different hex strings of equal length", () => {
    expect(safeEqualHex(hex("a"), hex("b"))).toBe(false);
  });

  it("returns false on length mismatch", () => {
    expect(safeEqualHex("aabb", "aabbcc")).toBe(false);
  });

  it("returns false for empty input (never throws)", () => {
    expect(safeEqualHex("", "")).toBe(false);
    expect(safeEqualHex("", hex("x"))).toBe(false);
  });
});
