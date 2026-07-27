import { describe, expect, it } from "vitest";
import {
  assembleBlankOptions,
  blankIsDropdown,
  duplicateBlankOptions,
  serveBlankOptions,
  type FillBlank,
} from "./fill-blank-question";

/** Deterministic shuffle: keep authored order so assertions stay stable. */
const noShuffle = <T>(a: T[]): T[] => [...a];
const reverse = <T>(a: T[]): T[] => [...a].reverse();

describe("blankIsDropdown", () => {
  it("is false when distractors are missing, empty, or whitespace-only", () => {
    expect(blankIsDropdown(undefined)).toBe(false);
    expect(blankIsDropdown({ accept: ["a"] })).toBe(false);
    expect(blankIsDropdown({ accept: ["a"], distractors: [] })).toBe(false);
    expect(blankIsDropdown({ accept: ["a"], distractors: ["  ", ""] })).toBe(false);
  });

  it("is true when at least one non-empty distractor exists", () => {
    expect(blankIsDropdown({ accept: ["a"], distractors: ["b"] })).toBe(true);
  });
});

describe("assembleBlankOptions", () => {
  it("returns null for typed blanks (no distractors)", () => {
    expect(assembleBlankOptions({ accept: ["cat"] }, noShuffle)).toBeNull();
    expect(assembleBlankOptions({ accept: ["cat"], distractors: [] }, noShuffle)).toBeNull();
  });

  it("merges accept[0] with distractors so the teacher cannot omit the correct answer", () => {
    const blank: FillBlank = { accept: ["cat", "kitty"], distractors: ["dog", "bird"] };
    expect(assembleBlankOptions(blank, noShuffle)).toEqual(["cat", "dog", "bird"]);
  });

  it("trims distractors and drops empties before building the list", () => {
    const blank: FillBlank = { accept: ["cat"], distractors: ["  dog  ", "", "  "] };
    expect(assembleBlankOptions(blank, noShuffle)).toEqual(["cat", "dog"]);
  });

  it("shuffles so the correct answer is not stuck at index 0", () => {
    const blank: FillBlank = { accept: ["cat"], distractors: ["dog", "bird"] };
    expect(assembleBlankOptions(blank, reverse)).toEqual(["bird", "dog", "cat"]);
  });

  it("falls back to distractors alone when accept[0] is empty", () => {
    const blank: FillBlank = { accept: ["  "], distractors: ["dog"] };
    expect(assembleBlankOptions(blank, noShuffle)).toEqual(["dog"]);
  });
});

describe("serveBlankOptions", () => {
  it("is index-aligned with blanks (typed → null, dropdown → options)", () => {
    const blanks: FillBlank[] = [
      { accept: ["a"] },
      { accept: ["b"], distractors: ["x", "y"] },
      { accept: ["c"], distractors: ["z"] },
    ];
    expect(serveBlankOptions(blanks, noShuffle)).toEqual([null, ["b", "x", "y"], ["c", "z"]]);
  });
});

describe("duplicateBlankOptions", () => {
  it("returns empty when distractors are unique and distinct from accept", () => {
    expect(duplicateBlankOptions({ accept: ["cat"], distractors: ["dog", "bird"] })).toEqual([]);
  });

  it("flags a distractor that matches an accepted answer under answerMatches", () => {
    // Distractors are trimmed before comparison, so the reported text is cleaned.
    expect(duplicateBlankOptions({ accept: ["cat"], distractors: ["  CAT "] })).toEqual(["CAT"]);
  });

  it("flags duplicate distractors against each other", () => {
    expect(duplicateBlankOptions({ accept: ["a"], distractors: ["dog", "dog"] })).toEqual(["dog"]);
  });

  it("reports each colliding distractor text only once", () => {
    expect(duplicateBlankOptions({ accept: ["a"], distractors: ["x", "x", "x"] })).toEqual(["x"]);
  });
});
