import { describe, expect, it } from "vitest";
import { nhaNho } from "@/brands/nha-nho";
import {
  buildPagePattern,
  DEFAULT_PATTERN_INTENSITY,
  isPatternIntensity,
  PAGE_PATTERN_KEYS,
  PATTERN_INTENSITY,
  type PagePatternKey,
} from "./page-pattern";

const KEYS: PagePatternKey[] = ["linen", "clouds", "crayon", "ruled", "chalk", "grid"];

describe("buildPagePattern", () => {
  it("derives every pattern from the skin's own ramp, never a hardcoded hex", () => {
    // The spec (§13.2) writes the strings with nha-nho's hex baked in. If the
    // builder copied those literals, recolouring the ramp would leave the
    // pattern behind — this is the test that makes that impossible.
    const recoloured = {
      ...nhaNho.ramps,
      primary: { ...nhaNho.ramps.primary, 600: "#ABCDEF" },
    };
    for (const key of KEYS) {
      const before = buildPagePattern(key, nhaNho.ramps).image;
      const after = buildPagePattern(key, recoloured).image;
      expect(after, `${key} ignored the ramp`).not.toBe(before);
      expect(after, `${key} kept the old primary`).toContain("171,205,239"); // #ABCDEF
    }
  });

  it("emits no image for `none` so a skin can opt out explicitly", () => {
    expect(buildPagePattern("none", nhaNho.ramps)).toEqual({ image: "none", size: "auto" });
  });

  it("gives linen a repeating weave and ruled a 28px line rhythm", () => {
    expect(buildPagePattern("linen", nhaNho.ramps).image).toContain(
      "repeating-linear-gradient(45deg",
    );
    expect(buildPagePattern("linen", nhaNho.ramps).size).toBe("auto");
    expect(buildPagePattern("clouds", nhaNho.ramps).size).toBe("100% 100%");
    expect(buildPagePattern("ruled", nhaNho.ramps).size).toBe("100% 28px, 100% 100%");
    expect(buildPagePattern("crayon", nhaNho.ramps).size).toBe("68px 68px");
    expect(buildPagePattern("chalk", nhaNho.ramps).size).toBe("auto, 100% 100%");
    expect(buildPagePattern("grid", nhaNho.ramps).size).toBe("32px 32px, 32px 32px");
  });

  it("uses the accent and premium ramps where the design calls for them", () => {
    // Crayon = "vụn bút sáp, 3 màu của chính bộ" (spec §7.3): teal + son + straw.
    // A one-colour crayon pattern would silently pass the ramp test above.
    const recoloured = {
      ...nhaNho.ramps,
      accent: { ...nhaNho.ramps.accent, 600: "#ABCDEF" },
      premium: { ...nhaNho.ramps.premium, 500: "#FEDCBA" },
    };
    const crayon = buildPagePattern("crayon", recoloured).image;
    expect(crayon).toContain("171,205,239"); // accent[600]
    expect(crayon).toContain("254,220,186"); // premium[500]
    // Ruled = dòng kẻ tím + vạch lề đỏ ⇒ must read the accent ramp too.
    expect(buildPagePattern("ruled", recoloured).image).toContain("171,205,239");
  });

  it("never emits `undefined` or `NaN` inside a CSS string", () => {
    for (const key of PAGE_PATTERN_KEYS) {
      const { image, size } = buildPagePattern(key, nhaNho.ramps);
      expect(image, key).not.toMatch(/undefined|NaN/);
      expect(size, key).not.toMatch(/undefined|NaN/);
    }
  });

  it("lists Web-safe keys for page patterns", () => {
    expect([...PAGE_PATTERN_KEYS]).toEqual([
      "linen",
      "clouds",
      "crayon",
      "ruled",
      "chalk",
      "grid",
      "none",
    ]);
  });
});

describe("intensity", () => {
  it("maps the three user choices onto real opacities", () => {
    expect(PATTERN_INTENSITY).toEqual({ flat: "0", soft: "0.55", bold: "1" });
    expect(DEFAULT_PATTERN_INTENSITY).toBe("soft");
  });

  it("rejects anything that is not one of the three", () => {
    expect(isPatternIntensity("soft")).toBe(true);
    expect(isPatternIntensity("flat")).toBe(true);
    expect(isPatternIntensity("bold")).toBe(true);
    expect(isPatternIntensity("0.55")).toBe(false);
    expect(isPatternIntensity("SOFT")).toBe(false);
    expect(isPatternIntensity(null)).toBe(false);
    expect(isPatternIntensity(undefined)).toBe(false);
    expect(isPatternIntensity(0.55)).toBe(false);
  });
});
