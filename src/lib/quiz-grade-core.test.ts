import { describe, expect, it } from "vitest";
import {
  blankMatches,
  fillBlankCorrect,
  gradeMatchingPairs,
  pairMatches,
  type GradableBlank,
  type GradablePair,
} from "./quiz-grade-core";

describe("blankMatches", () => {
  it("is false when the blank itself is missing", () => {
    expect(blankMatches(undefined, "4")).toBe(false);
  });
  it("matches any one of several accepted answers", () => {
    const blank: GradableBlank = { accept: ["4", "four"] };
    expect(blankMatches(blank, "FOUR")).toBe(true);
    expect(blankMatches(blank, "4")).toBe(true);
    expect(blankMatches(blank, "5")).toBe(false);
  });
  it("is math-aware when an accepted answer carries LaTeX (D-186)", () => {
    const blank: GradableBlank = { accept: ["$3x^2$"] };
    expect(blankMatches(blank, "$3x^{2}$")).toBe(true);
    expect(blankMatches(blank, "$3x^3$")).toBe(false);
  });
});

describe("fillBlankCorrect", () => {
  it("is false for a question with no blanks (vacuous-true guard)", () => {
    expect(fillBlankCorrect([], [])).toBe(false);
  });
  it("requires every blank to match", () => {
    const blanks: GradableBlank[] = [{ accept: ["4"] }, { accept: ["2"] }];
    expect(fillBlankCorrect(blanks, ["4", "2"])).toBe(true);
    expect(fillBlankCorrect(blanks, ["4", "3"])).toBe(false);
  });
  it("treats a missing given entry as an empty string, not a crash", () => {
    const blanks: GradableBlank[] = [{ accept: ["4"] }, { accept: ["2"] }];
    expect(fillBlankCorrect(blanks, ["4"])).toBe(false);
  });
});

describe("pairMatches", () => {
  it("is false when the expected right side is missing", () => {
    expect(pairMatches(undefined, "anything")).toBe(false);
  });
  it("is math-aware via answerMatches", () => {
    expect(pairMatches("$\\frac{1}{2}$", "$\\dfrac{1}{2}$")).toBe(true);
  });
});

describe("gradeMatchingPairs", () => {
  const pairs: GradablePair[] = [
    { left: "Vietnam", right: "Hanoi" },
    { left: "France", right: "Paris" },
    { left: "Japan", right: "Tokyo" },
  ];

  it("all-or-nothing: every pair must match to earn any points", () => {
    const g = gradeMatchingPairs(pairs, ["Hanoi", "Paris", "Tokyo"], false, 30);
    expect(g).toEqual({ correct: true, earned: 30, correctCount: 3 });
  });

  it("all-or-nothing: one wrong pair earns zero despite two correct", () => {
    const g = gradeMatchingPairs(pairs, ["Hanoi", "Paris", "Berlin"], false, 30);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
    expect(g.correctCount).toBe(2);
  });

  it("partial credit: earns proportional points per correct pair", () => {
    const g = gradeMatchingPairs(pairs, ["Hanoi", "Paris", "Berlin"], true, 30);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(20); // 2/3 * 30
    expect(g.correctCount).toBe(2);
  });

  it("guards against divide-by-zero when there are no pairs", () => {
    expect(gradeMatchingPairs([], [], true, 30)).toEqual({
      correct: false,
      earned: 0,
      correctCount: 0,
    });
    expect(gradeMatchingPairs([], [], false, 30)).toEqual({
      correct: false,
      earned: 0,
      correctCount: 0,
    });
  });

  it("treats a missing given entry as an empty string, not a crash", () => {
    const g = gradeMatchingPairs(pairs, ["Hanoi"], true, 30);
    expect(g.correctCount).toBe(1);
    expect(g.earned).toBe(10);
  });

  it("matchPartial defaults to all-or-nothing when undefined", () => {
    const g = gradeMatchingPairs(pairs, ["Hanoi", "Paris", "Berlin"], undefined, 30);
    expect(g.earned).toBe(0);
  });
});
