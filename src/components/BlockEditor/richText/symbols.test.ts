import { describe, it, expect } from "vitest";
import {
  SYMBOL_GROUPS,
  SYMBOL_GROUP_ORDER,
  type SymbolGroupKey,
} from "./symbols";

const EXPECTED_GROUPS: SymbolGroupKey[] = ["math", "greek", "arrows", "chemistry"];

describe("SYMBOL_GROUPS", () => {
  it("exposes exactly the four expected groups", () => {
    expect(Object.keys(SYMBOL_GROUPS).sort()).toEqual([...EXPECTED_GROUPS].sort());
  });

  it("gives every group a non-empty list of single-token strings", () => {
    for (const key of EXPECTED_GROUPS) {
      const list = SYMBOL_GROUPS[key];
      expect(Array.isArray(list)).toBe(true);
      expect(list.length).toBeGreaterThan(0);
      for (const sym of list) {
        expect(typeof sym).toBe("string");
        expect(sym.length).toBeGreaterThan(0);
      }
    }
  });

  it("has no duplicate symbol within a single group", () => {
    for (const key of EXPECTED_GROUPS) {
      const list = SYMBOL_GROUPS[key];
      expect(new Set(list).size, `duplicate in ${key}`).toBe(list.length);
    }
  });

  it("keeps the visually distinct Δ (Greek) and ∆ (increment) as separate chemistry entries", () => {
    // Guards a real trap: U+0394 and U+2206 look alike but are different code points.
    expect(SYMBOL_GROUPS.chemistry).toContain("Δ");
    expect(SYMBOL_GROUPS.chemistry).toContain("∆");
  });
});

describe("SYMBOL_GROUP_ORDER", () => {
  it("lists every group key exactly once", () => {
    expect([...SYMBOL_GROUP_ORDER].sort()).toEqual(Object.keys(SYMBOL_GROUPS).sort());
    expect(new Set(SYMBOL_GROUP_ORDER).size).toBe(SYMBOL_GROUP_ORDER.length);
  });

  it("only references keys that exist in SYMBOL_GROUPS", () => {
    for (const key of SYMBOL_GROUP_ORDER) {
      expect(SYMBOL_GROUPS[key]).toBeDefined();
    }
  });
});
