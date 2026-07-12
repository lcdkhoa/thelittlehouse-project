import { describe, expect, it } from "vitest";
import { createBrandTheme, createThemeSkin } from "./theme";

describe("skin themes", () => {
  it("createThemeSkin resolves a skin's primary into the palette", () => {
    const t = createThemeSkin("hoc-vui");
    expect(t.colorSchemes.light.palette.primary.main).toBe("#2563EB");
  });

  it("createBrandTheme still matches its brand skin (zero visual diff)", () => {
    const brand = createBrandTheme("nha-nho");
    const skin = createThemeSkin("nha-nho");
    expect(brand.colorSchemes.light.palette.primary.main).toBe(
      skin.colorSchemes.light.palette.primary.main,
    );
  });

  it("memoizes per id", () => {
    expect(createThemeSkin("hoc-vui")).toBe(createThemeSkin("hoc-vui"));
  });
});
