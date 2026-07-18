import { describe, it, expect } from "vitest";
import { compare, nextRung, LADDER, type Totals } from "./coverage-ratchet";

const base: Totals = { lines: 81.14, statements: 79.35, functions: 70.82, branches: 70.18 };

describe("compare", () => {
  it("reports no regression when coverage is unchanged", () => {
    expect(compare(base, base).regressions).toEqual([]);
  });

  it("flags a metric that dropped beyond tolerance", () => {
    const worse: Totals = { ...base, branches: 69.0 };
    expect(compare(base, worse).regressions).toEqual([
      { metric: "branches", from: 70.18, to: 69.0 },
    ]);
  });

  it("absorbs sub-tolerance noise from v8 instrumentation", () => {
    const noise: Totals = { ...base, branches: 70.12 };
    expect(compare(base, noise).regressions).toEqual([]);
  });

  it("reports an improvement worth banking", () => {
    const better: Totals = { ...base, branches: 71.5 };
    expect(compare(base, better).improvements).toEqual([
      { metric: "branches", from: 70.18, to: 71.5 },
    ]);
  });

  it("ignores an improvement too small to bank", () => {
    const better: Totals = { ...base, branches: 70.3 };
    expect(compare(base, better).improvements).toEqual([]);
  });
});

describe("nextRung", () => {
  it("names the next unmet rung", () => {
    expect(nextRung(70.18)).toBe(72);
    expect(nextRung(72.0)).toBe(75);
    expect(nextRung(77.9)).toBe(78);
    expect(nextRung(80.5)).toBe(82);
    expect(nextRung(83.1)).toBe(85);
    expect(nextRung(89.0)).toBe(90);
  });

  it("returns null once the 90% goal is reached", () => {
    expect(nextRung(90)).toBeNull();
    expect(nextRung(91.2)).toBeNull();
  });

  it("ladders 70 → 72 → 75 → 78 → 80 → 82 → 85 → 88 → 90", () => {
    expect(LADDER).toEqual([70, 72, 75, 78, 80, 82, 85, 88, 90]);
  });
});
