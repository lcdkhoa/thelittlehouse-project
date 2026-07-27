import { describe, expect, it } from "vitest";
import {
  blankMatches,
  fillBlankCorrect,
  gradeFillBlank,
  gradeMatchingPairs,
  gradeOrdering,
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

describe("gradeFillBlank", () => {
  const blanks: GradableBlank[] = [{ accept: ["cat"] }, { accept: ["dog"] }, { accept: ["bird"] }];

  it("all-or-nothing: one wrong blank earns zero despite two correct", () => {
    const g = gradeFillBlank(blanks, ["cat", "dog", "fish"], false, 30);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
    expect(g.correctCount).toBe(2);
  });

  it("partial credit: earns proportional points per correct blank", () => {
    const g = gradeFillBlank(blanks, ["cat", "dog", "fish"], true, 30);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(20);
    expect(g.correctCount).toBe(2);
  });

  it("blankPartial undefined defaults to all-or-nothing (legacy rows)", () => {
    const g = gradeFillBlank(blanks, ["cat", "dog", "fish"], undefined, 30);
    expect(g.earned).toBe(0);
  });

  it("correct stays false under partial when any blank is wrong", () => {
    const g = gradeFillBlank(blanks, ["cat", "dog", "fish"], true, 30);
    expect(g.correct).toBe(false);
  });

  it("guards against divide-by-zero when there are no blanks", () => {
    expect(gradeFillBlank([], [], true, 10)).toEqual({
      correct: false,
      earned: 0,
      correctCount: 0,
    });
  });
});

describe("gradeOrdering", () => {
  const items = ["A", "B", "C"];

  it("all-or-nothing: a perfect relative order shifted one slot scores zero", () => {
    // Learner placed B,C,A — relative cycle is intact but every absolute slot is wrong.
    const g = gradeOrdering(items, ["B", "C", "A"], false, 30);
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
    expect(g.correctCount).toBe(0);
  });

  it("partial credit: awards only absolute-position matches", () => {
    const g = gradeOrdering(items, ["A", "C", "B"], true, 30);
    expect(g.correct).toBe(false);
    expect(g.correctCount).toBe(1);
    expect(g.earned).toBe(10);
  });

  it("partialCredit undefined defaults ON (unlike blankPartial)", () => {
    const g = gradeOrdering(items, ["A", "C", "B"], undefined, 30);
    expect(g.earned).toBe(10);
  });

  it("full match earns all points under either mode", () => {
    expect(gradeOrdering(items, ["A", "B", "C"], false, 30)).toEqual({
      correct: true,
      earned: 30,
      correctCount: 3,
    });
    expect(gradeOrdering(items, ["A", "B", "C"], true, 30).earned).toBe(30);
  });

  it("extra given entries cannot inflate the correct count", () => {
    const g = gradeOrdering(items, ["A", "B", "C", "D", "E"], true, 30);
    expect(g.correctCount).toBe(3);
    expect(g.correct).toBe(true);
  });

  it("guards against divide-by-zero when there are no items", () => {
    expect(gradeOrdering([], [], true, 10)).toEqual({
      correct: false,
      earned: 0,
      correctCount: 0,
    });
  });
});
