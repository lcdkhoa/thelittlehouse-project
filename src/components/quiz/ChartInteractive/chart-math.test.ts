import { describe, expect, it } from "vitest";
import { clampBar, prefixSums, setValueTrade, snap, tradeBoundary } from "./chart-math";

/**
 * chart-math — pure value helpers for the interactive chart widget (D-141).
 * PIE/AREA trade between adjacent parts keeping a fixed total; BAR is independent.
 */

describe("snap", () => {
  it("rounds to the step granularity", () => {
    expect(snap(12.4, 5)).toBe(10);
    expect(snap(13, 5)).toBe(15);
  });
  it("guards a non-positive step (treats as 1)", () => {
    expect(snap(3.6, 0)).toBe(4);
    expect(snap(3.6, -2)).toBe(4);
  });
});

describe("prefixSums", () => {
  it("returns cumulative boundary positions", () => {
    expect(prefixSums([30, 20, 50])).toEqual([30, 50, 100]);
  });
  it("handles an empty array", () => {
    expect(prefixSums([])).toEqual([]);
  });
});

describe("tradeBoundary", () => {
  it("trades value between two adjacent parts, keeping the total", () => {
    const out = tradeBoundary([30, 20, 50], 0, 40, 1);
    expect(out).toEqual([40, 10, 50]);
    expect(out.reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("clamps so neither adjacent part goes below its bounds", () => {
    const out = tradeBoundary([30, 20, 50], 0, 999, 1);
    // boundary cannot exceed cum[k+1] = 50
    expect(out[0] + out[1]).toBe(50);
  });
  it("is a no-op for an out-of-range boundary index", () => {
    expect(tradeBoundary([30, 70], 5, 40, 1)).toEqual([30, 70]);
    expect(tradeBoundary([30, 70], -1, 40, 1)).toEqual([30, 70]);
  });
});

describe("setValueTrade", () => {
  it("sets a part and trades the difference with the next part", () => {
    const out = setValueTrade([40, 60], 0, 30, 1);
    expect(out).toEqual([30, 70]);
  });
  it("trades with the previous part for the last index", () => {
    const out = setValueTrade([40, 60], 1, 30, 1);
    expect(out).toEqual([70, 30]);
  });
  it("clamps the target to the shared pool", () => {
    const out = setValueTrade([40, 60], 0, 999, 1);
    expect(out).toEqual([100, 0]);
  });
  it("is a no-op for a single-element array or bad index", () => {
    expect(setValueTrade([100], 0, 50, 1)).toEqual([100]);
    expect(setValueTrade([40, 60], 9, 50, 1)).toEqual([40, 60]);
  });
});

describe("clampBar", () => {
  it("clamps to 0..max and snaps", () => {
    expect(clampBar(12.4, 5, 100)).toBe(10);
    expect(clampBar(-5, 1, 100)).toBe(0);
    expect(clampBar(150, 1, 100)).toBe(100);
  });
});
