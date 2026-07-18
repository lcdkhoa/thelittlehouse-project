import { describe, it, expect } from "vitest";
import {
  MATH_STRUCTURES,
  toPreviewLatex,
  type MathStructureCategoryKey,
} from "./mathStructures";

const EXPECTED_KEYS: MathStructureCategoryKey[] = [
  "fraction",
  "script",
  "radical",
  "integral",
  "largeOp",
  "bracket",
  "function",
  "accent",
  "limitLog",
  "matrix",
];

describe("toPreviewLatex", () => {
  it("replaces every `#?` placeholder with a KaTeX box", () => {
    expect(toPreviewLatex("\\frac{#?}{#?}")).toBe("\\frac{\\square}{\\square}");
  });

  it("leaves latex without placeholders untouched", () => {
    expect(toPreviewLatex("\\pi")).toBe("\\pi");
  });

  it("replaces all occurrences, not just the first", () => {
    const out = toPreviewLatex("#?#?#?");
    expect(out).toBe("\\square\\square\\square");
    expect(out).not.toContain("#?");
  });
});

describe("MATH_STRUCTURES catalog", () => {
  it("exposes exactly the expected active categories in order", () => {
    expect(MATH_STRUCTURES.map((c) => c.key)).toEqual(EXPECTED_KEYS);
  });

  it("has no duplicate category keys", () => {
    const keys = MATH_STRUCTURES.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives every category a non-empty repr and at least one item", () => {
    for (const cat of MATH_STRUCTURES) {
      expect(typeof cat.repr).toBe("string");
      expect(cat.repr.length).toBeGreaterThan(0);
      expect(cat.items.length).toBeGreaterThan(0);
    }
  });

  it("gives every item a non-empty latex string", () => {
    for (const cat of MATH_STRUCTURES) {
      for (const item of cat.items) {
        expect(typeof item.latex).toBe("string");
        expect(item.latex.length).toBeGreaterThan(0);
      }
    }
  });

  it("has no duplicate latex within any single category", () => {
    for (const cat of MATH_STRUCTURES) {
      const latexes = cat.items.map((i) => i.latex);
      expect(new Set(latexes).size, `duplicate in ${cat.key}`).toBe(latexes.length);
    }
  });

  it("every placeholder-bearing item still resolves to a preview free of `#?`", () => {
    for (const cat of MATH_STRUCTURES) {
      for (const item of cat.items) {
        expect(toPreviewLatex(item.latex)).not.toContain("#?");
      }
    }
  });

  it("fraction category leads with the canonical \\frac template", () => {
    const fraction = MATH_STRUCTURES.find((c) => c.key === "fraction");
    expect(fraction?.items[0].latex).toBe("\\frac{#?}{#?}");
  });
});
