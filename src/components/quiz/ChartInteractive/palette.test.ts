import { describe, expect, it } from "vitest";
import type { BrandRamps } from "@/brands/types";
import { seriesColor } from "./palette";

/**
 * `seriesColor` assigns CHART series colours from the active brand's ramps in a
 * fixed order (D-141), cycling by modulo so an out-of-range index wraps rather
 * than returning undefined.
 */

/** Minimal ramp: every shade maps to a unique sentinel so we can assert order. */
function ramp(prefix: string) {
  return Object.fromEntries(
    [50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((s) => [s, `${prefix}-${s}`]),
  ) as unknown as BrandRamps["primary"];
}

const RAMPS = {
  primary: ramp("primary"),
  accent: ramp("accent"),
  premium: ramp("premium"),
  info: ramp("info"),
} as unknown as BrandRamps;

describe("seriesColor", () => {
  it("uses the brand primary 500 for the first series", () => {
    expect(seriesColor(RAMPS, 0)).toBe("primary-500");
  });

  it("follows the fixed categorical order across the first several series", () => {
    expect(seriesColor(RAMPS, 1)).toBe("premium-500");
    expect(seriesColor(RAMPS, 2)).toBe("info-400");
    expect(seriesColor(RAMPS, 3)).toBe("accent-400");
    expect(seriesColor(RAMPS, 4)).toBe("primary-300");
  });

  it("never draws from the success/error ramps (reserved for review state)", () => {
    for (let i = 0; i < 12; i++) {
      expect(seriesColor(RAMPS, i)).not.toMatch(/success|error/);
    }
  });

  it("wraps by modulo so index 12 reuses the first colour", () => {
    expect(seriesColor(RAMPS, 12)).toBe(seriesColor(RAMPS, 0));
    expect(seriesColor(RAMPS, 13)).toBe(seriesColor(RAMPS, 1));
  });

  it("returns a defined colour for every index in a full 12-series chart", () => {
    for (let i = 0; i < 12; i++) {
      expect(seriesColor(RAMPS, i)).toBeTypeOf("string");
    }
  });
});
