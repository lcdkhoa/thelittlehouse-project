import { describe, expect, it } from "vitest";
import { DEFAULT_SHAPE } from "@/styles/default-shape";
import { buildSkinTheme, createThemeSkin } from "@/styles/theme";
import { getThemeSkin, isThemeId, resolveSkinId, THEME_IDS, THEMES } from "./registry";

describe("theme registry", () => {
  it("exposes all 6 theme skins with skin data", () => {
    expect(THEME_IDS).toEqual([
      "nha-nho",
      "hoc-vui",
      "hop-mau",
      "muc-tim",
      "bang-xanh",
      "tia-sang",
    ]);
    expect(THEMES["hoc-vui"].skin.semantic.primary.main).toBe("#2563EB");
    expect(THEMES["nha-nho"].skin.semantic.primary.main).toBe("#1F5C43");
    expect(THEMES["hop-mau"].skin.semantic.primary.main).toBe("#0C7A6F");
    expect(THEMES["muc-tim"].skin.semantic.primary.main).toBe("#5C3A9E");
    expect(THEMES["bang-xanh"].skin.semantic.primary.main).toBe("#123C47");
    expect(THEMES["tia-sang"].skin.semantic.primary.main).toBe("#026597");
  });

  it("isThemeId narrows only known ids", () => {
    expect(isThemeId("hoc-vui")).toBe(true);
    expect(isThemeId("hop-mau")).toBe(true);
    expect(isThemeId("muc-tim")).toBe(true);
    expect(isThemeId("bang-xanh")).toBe(true);
    expect(isThemeId("tia-sang")).toBe(true);
    expect(isThemeId("nope")).toBe(false);
    expect(isThemeId(null)).toBe(false);
  });

  it("getThemeSkin returns correct skin or falls back to default brand skin", () => {
    expect(getThemeSkin("hoc-vui").semantic.primary.main).toBe("#2563EB");
    expect(getThemeSkin("hop-mau").semantic.primary.main).toBe("#0C7A6F");
    expect(getThemeSkin("muc-tim").semantic.primary.main).toBe("#5C3A9E");
    expect(getThemeSkin("bang-xanh").semantic.primary.main).toBe("#123C47");
    expect(getThemeSkin("tia-sang").semantic.primary.main).toBe("#026597");
    expect(getThemeSkin("unknown-id").semantic.primary.main).toBe("#1F5C43");
    expect(getThemeSkin(undefined).semantic.primary.main).toBe("#1F5C43"); // nha-nho default
  });

  it("resolveSkinId resolves skin preset for any user (un-gated D-356)", () => {
    expect(resolveSkinId({ themePreset: "hoc-vui", canUse: true, hostBrandId: "nha-nho" })).toBe(
      "hoc-vui",
    );
    expect(resolveSkinId({ themePreset: "hoc-vui", canUse: false, hostBrandId: "nha-nho" })).toBe(
      "hoc-vui",
    );
    expect(resolveSkinId({ themePreset: null, canUse: true, hostBrandId: "hoc-vui" })).toBe(
      "hoc-vui",
    );
    expect(resolveSkinId({ themePreset: "garbage", canUse: true, hostBrandId: "nha-nho" })).toBe(
      "nha-nho",
    );
  });

  describe("skin shape (D-433)", () => {
    it("DEFAULT_SHAPE locks the literal tokens and is deeply frozen", () => {
      expect(DEFAULT_SHAPE).toEqual({
        radius: { xs: 8, sm: 12, md: 18, lg: 24, xl: 34, pill: 9999 },
        text: {
          "2xs": "0.6875rem",
          xs: "0.75rem",
          sm: "0.8125rem",
          md: "0.875rem",
          base: "0.9375rem",
          lg: "1rem",
          xl: "1.125rem",
        },
        shadowStrength: 1,
        radiusScale: 1,
        buttonShape: "radius",
        inputStyle: "outlined",
        borderWidth: 1,
        shadowStyle: "soft",
        surface: "outlined",
        density: "regular",
        typeRatio: 1.25,
      });
      expect(Object.isFrozen(DEFAULT_SHAPE)).toBe(true);
      expect(Object.isFrozen(DEFAULT_SHAPE.radius)).toBe(true);
      expect(Object.isFrozen(DEFAULT_SHAPE.text)).toBe(true);
    });

    it("every skin carries a shape", () => {
      for (const id of THEME_IDS) {
        expect(getThemeSkin(id).shape).toMatchObject({
          radius: DEFAULT_SHAPE.radius,
          text: DEFAULT_SHAPE.text,
          shadowStrength: DEFAULT_SHAPE.shadowStrength,
        });
      }
    });

    it("a skin can change geometry", () => {
      const theme = buildSkinTheme({
        ...getThemeSkin("nha-nho"),
        shape: { ...DEFAULT_SHAPE, radius: { ...DEFAULT_SHAPE.radius, md: 4 } },
      });
      expect(theme.shape.borderRadius).toBe(4);
    });

    it("default shadows stay byte-identical", () => {
      expect(createThemeSkin("nha-nho").shadows[1]).toBe(
        "0px 1px 2.2px rgba(var(--lh-shadow-rgb),0.052), 0px 1px 1px rgba(var(--lh-shadow-rgb),0.036)",
      );
    });

    it("shadowStrength scales opacity", () => {
      const theme = buildSkinTheme({
        ...getThemeSkin("nha-nho"),
        shape: { ...DEFAULT_SHAPE, shadowStrength: 2 },
      });
      expect(theme.shadows[1]).toContain(",0.104)");
    });
  });
});
