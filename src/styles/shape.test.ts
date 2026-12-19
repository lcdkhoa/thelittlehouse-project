import { describe, expect, it } from "vitest";
import { nhaNho } from "@/brands/nha-nho";
import { SHAPE_VAR_NAMES, shapeCssVars } from "./shape";

describe("shapeCssVars", () => {
  it("Nhà nhỏ resolves to today's look", () => {
    expect(shapeCssVars(nhaNho)).toEqual({
      "--mui-shape-borderRadius": "18px",
      "--lh-radius-xs": "8px",
      "--lh-radius-sm": "12px",
      "--lh-radius-md": "18px",
      "--lh-radius-lg": "24px",
      "--lh-radius-xl": "34px",
      "--lh-radius-pill": "9999px",
      "--lh-radius-btn": "12px",
      "--lh-radius-chip": "8px",
      "--lh-input-radius": "12px",
      "--lh-input-bw": "1px",
      "--lh-input-bw-focus": "2px",
      "--lh-card-border-w": "1px",
      "--lh-card-border-c": nhaNho.semantic.divider,
      "--lh-card-shadow": "none",
      "--lh-card-bg": nhaNho.semantic.background.paper,
      "--lh-shadow-btn": "none",
      "--lh-density": "1",
      "--lh-h1": "2.75rem",
      "--lh-h2": "2.125rem",
      "--lh-h3": "1.6875rem",
      "--lh-h4": "1.375rem",
      "--lh-heading-wt-1": "700",
      "--lh-heading-wt": "600",
    });
  });

  it("patch overrides only its own keys", () => {
    const base = shapeCssVars(nhaNho);
    const patched = shapeCssVars(nhaNho, { radiusScale: 0.5 });

    expect(patched["--lh-radius-xs"]).toBe("4px");
    expect(patched["--lh-radius-sm"]).toBe("6px");
    expect(patched["--lh-radius-md"]).toBe("9px");
    expect(patched["--mui-shape-borderRadius"]).toBe("9px");
    expect(patched["--lh-radius-lg"]).toBe("12px");
    expect(patched["--lh-radius-xl"]).toBe("17px");
    expect(patched["--lh-radius-btn"]).toBe("6px");
    expect(patched["--lh-radius-chip"]).toBe("4px");
    expect(patched["--lh-input-radius"]).toBe("6px");

    expect(patched["--lh-card-border-w"]).toBe(base["--lh-card-border-w"]);
    expect(patched["--lh-card-border-c"]).toBe(base["--lh-card-border-c"]);
    expect(patched["--lh-card-shadow"]).toBe(base["--lh-card-shadow"]);
    expect(patched["--lh-card-bg"]).toBe(base["--lh-card-bg"]);
  });

  it("pill buttons and chips", () => {
    const vars = shapeCssVars(nhaNho, { buttonShape: "pill" });
    expect(vars["--lh-radius-btn"]).toBe("9999px");
    expect(vars["--lh-radius-chip"]).toBe("9999px");
  });

  it("underline inputs have no side borders", () => {
    const vars = shapeCssVars(nhaNho, { inputStyle: "underline" });
    expect(vars["--lh-input-radius"]).toBe("0px");
    expect(vars["--lh-input-bw"]).toBe("0 0 1px 0");
    expect(vars["--lh-input-bw-focus"]).toBe("0 0 2px 0");
  });

  it("raised + hard: ink border at bw 2 and sticker shadow", () => {
    const ink = nhaNho.ramps.neutral[900];
    const vars = shapeCssVars(nhaNho, {
      surface: "raised",
      shadowStyle: "hard",
      borderWidth: 2,
    });
    expect(vars["--lh-card-border-w"]).toBe("2px");
    expect(vars["--lh-card-border-c"]).toBe(ink);
    expect(vars["--lh-card-shadow"]).toBe(`3px 3px 0 ${ink}`);
    expect(vars["--lh-shadow-btn"]).toBe(`2px 2px 0 ${ink}`);
  });

  it("filled cards use background.body", () => {
    const vars = shapeCssVars(nhaNho, { surface: "filled" });
    expect(vars["--lh-card-bg"]).toBe(nhaNho.semantic.background.body);
  });

  it("radiusScale 0 gives square corners", () => {
    const vars = shapeCssVars(nhaNho, { radiusScale: 0 });
    expect(vars["--mui-shape-borderRadius"]).toBe("0px");
    expect(vars["--lh-radius-xs"]).toBe("0px");
    expect(vars["--lh-radius-sm"]).toBe("0px");
    expect(vars["--lh-radius-md"]).toBe("0px");
    expect(vars["--lh-radius-lg"]).toBe("0px");
    expect(vars["--lh-radius-xl"]).toBe("0px");
    expect(vars["--lh-radius-btn"]).toBe("0px");
    expect(vars["--lh-radius-chip"]).toBe("0px");
    expect(vars["--lh-input-radius"]).toBe("0px");
    expect(vars["--lh-radius-pill"]).toBe("9999px");
  });

  it("SHAPE_VAR_NAMES lists exactly the emitted keys", () => {
    const keys = Object.keys(shapeCssVars(nhaNho)).sort();
    expect([...SHAPE_VAR_NAMES].sort()).toEqual(keys);
    expect(SHAPE_VAR_NAMES.length).toBe(keys.length);
  });

  it("outlined cards keep a 1px line border even at borderWidth 0", () => {
    const outlined = shapeCssVars(nhaNho, { surface: "outlined", borderWidth: 0 });
    expect(outlined["--lh-card-border-w"]).toBe("1px");
    expect(outlined["--lh-card-border-c"]).toBe(nhaNho.semantic.divider);

    const raised = shapeCssVars(nhaNho, { surface: "raised", borderWidth: 0 });
    expect(raised["--lh-card-border-w"]).toBe("0px");
    expect(raised["--lh-card-border-c"]).toBe("transparent");
  });

  it("hard shadow turns a 1px border ink", () => {
    const ink = nhaNho.ramps.neutral[900];
    const vars = shapeCssVars(nhaNho, {
      surface: "raised",
      borderWidth: 1,
      shadowStyle: "hard",
    });
    expect(vars["--lh-card-border-c"]).toBe(ink);
    expect(vars["--lh-card-border-w"]).toBe("1px");
    expect(vars["--lh-card-shadow"]).toBe(`3px 3px 0 ${ink}`);
    expect(vars["--lh-shadow-btn"]).toBe(`2px 2px 0 ${ink}`);
  });

  it.each([
    {
      typeRatio: 1.2 as const,
      h: ["2.375rem", "2rem", "1.625rem", "1.375rem"],
      wt1: "700",
      wt: "600",
    },
    {
      typeRatio: 1.333 as const,
      h: ["3.25rem", "2.4375rem", "1.8125rem", "1.375rem"],
      wt1: "800",
      wt: "700",
    },
  ])("typeRatio $typeRatio sets heading scale and weights", ({ typeRatio, h, wt1, wt }) => {
    const vars = shapeCssVars(nhaNho, { typeRatio });
    expect(vars["--lh-h1"]).toBe(h[0]);
    expect(vars["--lh-h2"]).toBe(h[1]);
    expect(vars["--lh-h3"]).toBe(h[2]);
    expect(vars["--lh-h4"]).toBe(h[3]);
    expect(vars["--lh-heading-wt-1"]).toBe(wt1);
    expect(vars["--lh-heading-wt"]).toBe(wt);
  });
});
