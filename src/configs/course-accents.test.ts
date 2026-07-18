import { describe, expect, it } from "vitest";
import {
  COURSE_ACCENTS,
  COURSE_ACCENT_KEYS,
  courseAccentCssVars,
  isCourseAccentKey,
} from "./course-accents";

describe("isCourseAccentKey", () => {
  it("accepts every declared accent key", () => {
    for (const key of COURSE_ACCENT_KEYS) {
      expect(isCourseAccentKey(key)).toBe(true);
    }
  });

  it("rejects unknown strings and non-string values", () => {
    expect(isCourseAccentKey("pine")).toBe(false); // brand default, not in the pick list
    expect(isCourseAccentKey("")).toBe(false);
    expect(isCourseAccentKey(null)).toBe(false);
    expect(isCourseAccentKey(undefined)).toBe(false);
    expect(isCourseAccentKey(123)).toBe(false);
    expect(isCourseAccentKey({})).toBe(false);
  });
});

describe("courseAccentCssVars", () => {
  it("re-points the MUI primary slot at the accent's hex values", () => {
    const vars = courseAccentCssVars("lake");
    const a = COURSE_ACCENTS.lake;
    expect(vars["--mui-palette-primary-main"]).toBe(a.main);
    expect(vars["--mui-palette-primary-dark"]).toBe(a.dark);
    expect(vars["--mui-palette-primary-light"]).toBe(a.light);
    expect(vars["--mui-palette-primary-contrastText"]).toBe(a.contrastText);
    expect(vars["--lh-action-primary"]).toBe(a.main);
    expect(vars["--lh-course-accent"]).toBe(a.main);
  });

  it("derives the MUI mainChannel as space-separated r g b from the hex", () => {
    // son main = #B93E22 → 185 62 34
    const vars = courseAccentCssVars("son");
    expect(vars["--mui-palette-primary-mainChannel"]).toBe("185 62 34");
  });

  it("expresses the interaction tints as comma-separated rgba() of the same channel", () => {
    const vars = courseAccentCssVars("son");
    expect(vars["--mui-palette-action-hover"]).toBe("rgba(185,62,34,0.06)");
    expect(vars["--mui-palette-action-selected"]).toBe("rgba(185,62,34,0.1)");
    expect(vars["--mui-palette-action-focus"]).toBe("rgba(185,62,34,0.18)");
    expect(vars["--lh-selection-bg"]).toBe("rgba(185,62,34,0.18)");
  });

  it("produces a var map for every accent key without throwing", () => {
    for (const key of COURSE_ACCENT_KEYS) {
      const vars = courseAccentCssVars(key);
      expect(Object.keys(vars).length).toBeGreaterThan(0);
      // channel is always three integers separated by spaces
      expect(vars["--mui-palette-primary-mainChannel"]).toMatch(/^\d{1,3} \d{1,3} \d{1,3}$/);
    }
  });
});
