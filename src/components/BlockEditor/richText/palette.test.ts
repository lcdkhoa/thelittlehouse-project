import { describe, it, expect } from "vitest";
import {
  TEXT_COLORS,
  HIGHLIGHT_COLORS,
  ALLOWED_COLOR_VALUES,
  richColorVars,
} from "./palette";

describe("TEXT_COLORS", () => {
  it("derives cssVar/value from the key under the --rc-text- prefix", () => {
    for (const c of TEXT_COLORS) {
      expect(c.cssVar).toBe(`--rc-text-${c.key}`);
      expect(c.value).toBe(`var(--rc-text-${c.key})`);
      expect(c.color).toMatch(/^#|^rgba?\(/);
    }
  });

  it("has unique keys", () => {
    const keys = TEXT_COLORS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("HIGHLIGHT_COLORS", () => {
  it("derives cssVar/value from the key under the --rc-hl- prefix", () => {
    for (const c of HIGHLIGHT_COLORS) {
      expect(c.cssVar).toBe(`--rc-hl-${c.key}`);
      expect(c.value).toBe(`var(--rc-hl-${c.key})`);
    }
  });

  it("uses translucent rgba tints so underlying text stays readable", () => {
    for (const c of HIGHLIGHT_COLORS) {
      expect(c.color).toMatch(/^rgba\(/);
    }
  });

  it("has unique keys", () => {
    const keys = HIGHLIGHT_COLORS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("ALLOWED_COLOR_VALUES", () => {
  it("contains every text and highlight value and nothing else", () => {
    const expected = [...TEXT_COLORS, ...HIGHLIGHT_COLORS].map((c) => c.value);
    expect(ALLOWED_COLOR_VALUES.size).toBe(expected.length);
    for (const v of expected) {
      expect(ALLOWED_COLOR_VALUES.has(v)).toBe(true);
    }
  });

  it("rejects an arbitrary/crafted css value", () => {
    expect(ALLOWED_COLOR_VALUES.has("var(--evil)")).toBe(false);
    expect(ALLOWED_COLOR_VALUES.has("red")).toBe(false);
  });
});

describe("richColorVars", () => {
  it("emits one cssVar->color entry for every palette color", () => {
    const vars = richColorVars();
    const all = [...TEXT_COLORS, ...HIGHLIGHT_COLORS];
    expect(Object.keys(vars)).toHaveLength(all.length);
    for (const c of all) {
      expect(vars[c.cssVar]).toBe(c.color);
    }
  });
});
