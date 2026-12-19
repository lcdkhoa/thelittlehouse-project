import { describe, expect, it } from "vitest";
import { shapePatchSchema, themeOverridesSchema, updateThemeSchema } from "./validation";

describe("shapePatchSchema", () => {
  it("accepts valid sparse patch and strips unknown keys", () => {
    const parsed = shapePatchSchema.parse({
      radiusScale: 0.5,
      buttonShape: "pill",
      borderWidth: 2,
      typeRatio: 1.333,
      unknownKey: "drop-me",
    });
    expect(parsed).toEqual({
      radiusScale: 0.5,
      buttonShape: "pill",
      borderWidth: 2,
      typeRatio: 1.333,
    });
  });

  it("rejects out-of-range radiusScale or invalid enum values", () => {
    expect(shapePatchSchema.safeParse({ radiusScale: 5 }).success).toBe(false);
    expect(shapePatchSchema.safeParse({ radiusScale: -0.1 }).success).toBe(false);
    expect(shapePatchSchema.safeParse({ borderWidth: 3 }).success).toBe(false);
    expect(shapePatchSchema.safeParse({ typeRatio: 1.5 }).success).toBe(false);
    expect(shapePatchSchema.safeParse({ density: "huge" }).success).toBe(false);
  });
});

describe("themeOverridesSchema", () => {
  it("accepts learnLayout alongside shape tokens", () => {
    expect(themeOverridesSchema.parse({ density: "airy", learnLayout: "board" })).toEqual({
      density: "airy",
      learnLayout: "board",
    });
  });

  it("rejects invalid learnLayout", () => {
    expect(themeOverridesSchema.safeParse({ learnLayout: "grid" }).success).toBe(false);
  });
});

describe("updateThemeSchema", () => {
  it("accepts themeOverrides-only body (object or null)", () => {
    expect(updateThemeSchema.parse({ themeOverrides: { radiusScale: 1 } })).toEqual({
      themeOverrides: { radiusScale: 1 },
    });
    expect(updateThemeSchema.parse({ themeOverrides: null })).toEqual({
      themeOverrides: null,
    });
  });

  it("rejects empty object", () => {
    expect(updateThemeSchema.safeParse({}).success).toBe(false);
  });
});
