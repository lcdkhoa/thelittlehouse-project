import { describe, expect, it } from "vitest";
import { getThemeSkin, isThemeId, resolveSkinId, THEME_IDS, THEMES } from "./registry";

describe("theme registry", () => {
  it("exposes both v1 themes with skin data", () => {
    expect(THEME_IDS).toEqual(["nha-nho", "hoc-vui"]);
    expect(THEMES["hoc-vui"].skin.semantic.primary.main).toBe("#2563EB");
    expect(THEMES["nha-nho"].skin.semantic.primary.main).toBe("#1F5C43");
  });

  it("isThemeId narrows only known ids", () => {
    expect(isThemeId("hoc-vui")).toBe(true);
    expect(isThemeId("nope")).toBe(false);
    expect(isThemeId(null)).toBe(false);
  });

  it("getThemeSkin falls back to the default brand skin", () => {
    expect(getThemeSkin("hoc-vui").semantic.primary.main).toBe("#2563EB");
    expect(getThemeSkin(undefined).semantic.primary.main).toBe("#1F5C43"); // nha-nho default
  });

  it("resolveSkinId is fail-closed on entitlement", () => {
    expect(resolveSkinId({ themePreset: "hoc-vui", canUse: true, hostBrandId: "nha-nho" })).toBe(
      "hoc-vui",
    );
    expect(resolveSkinId({ themePreset: "hoc-vui", canUse: false, hostBrandId: "nha-nho" })).toBe(
      "nha-nho",
    );
    expect(resolveSkinId({ themePreset: null, canUse: true, hostBrandId: "hoc-vui" })).toBe(
      "hoc-vui",
    );
    expect(resolveSkinId({ themePreset: "garbage", canUse: true, hostBrandId: "nha-nho" })).toBe(
      "nha-nho",
    );
  });
});
