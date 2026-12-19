import { describe, expect, it } from "vitest";
import { skinCssVars } from "./skin-css-vars";

describe("skinCssVars", () => {
  it("emits MUI palette + --lh + font vars for a skin", () => {
    const v = skinCssVars("hoc-vui");
    expect(v["--mui-palette-primary-main"]).toBe("#2563EB");
    expect(v["--lh-action-primary"]).toBe("#2563EB");
    expect(v["--font-body"]).toContain("--font-nunito");
  });

  it("default skin matches the host brand action color", () => {
    expect(skinCssVars("nha-nho")["--lh-action-primary"]).toBe("#1F5C43");
  });

  it("emits shape radius vars into subtree overrides", () => {
    expect(skinCssVars("hop-mau")["--lh-radius-md"]).toBe("23px");
  });
});
