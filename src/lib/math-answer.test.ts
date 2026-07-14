import { describe, expect, it } from "vitest";
import { answerMatches, containsMath, normalizeMathAnswer, splitOutsideMath } from "./math-answer";

describe("containsMath", () => {
  it("detects a `$…$` run", () => {
    expect(containsMath("$x^2$")).toBe(true);
    expect(containsMath("diện tích là $\\pi r^2$")).toBe(true);
  });
  it("is false for plain text and empty input", () => {
    expect(containsMath("Hà Nội")).toBe(false);
    expect(containsMath("")).toBe(false);
    expect(containsMath(undefined)).toBe(false);
  });
});

describe("normalizeMathAnswer", () => {
  it("strips inline and block delimiters", () => {
    expect(normalizeMathAnswer("$x^2$")).toBe("x^2");
    expect(normalizeMathAnswer("$$x^2$$")).toBe("x^2");
  });
  it("drops whitespace and LaTeX spacing macros", () => {
    expect(normalizeMathAnswer("$x + 1$")).toBe("x+1");
    expect(normalizeMathAnswer("$x \\, + \\quad 1$")).toBe("x+1");
  });
  it("unifies \\dfrac / \\tfrac with \\frac", () => {
    expect(normalizeMathAnswer("$\\dfrac{1}{2}$")).toBe(normalizeMathAnswer("$\\frac{1}{2}$"));
    expect(normalizeMathAnswer("$\\tfrac{1}{2}$")).toBe(normalizeMathAnswer("$\\frac{1}{2}$"));
  });
  it("drops \\left / \\right sizing", () => {
    expect(normalizeMathAnswer("$\\left(x+1\\right)$")).toBe("(x+1)");
  });
  it("unwraps braces around a single token", () => {
    // MathLive emits \frac{1}{2}; a teacher may hand-type \frac12 — same answer.
    expect(normalizeMathAnswer("\\frac{1}{2}")).toBe(normalizeMathAnswer("\\frac12"));
    expect(normalizeMathAnswer("x^{2}")).toBe("x^2");
    expect(normalizeMathAnswer("\\sqrt{2}")).toBe("\\sqrt2");
  });
  it("keeps multi-character groups intact", () => {
    expect(normalizeMathAnswer("x^{10}")).toBe("x^{10}");
  });
});

describe("answerMatches", () => {
  it("compares plain text case-insensitively, trimmed (unchanged behaviour)", () => {
    expect(answerMatches("Hà Nội", "  hà nội ")).toBe(true);
    expect(answerMatches("Hà Nội", "Huế")).toBe(false);
  });
  it("matches math written in different but equivalent LaTeX", () => {
    expect(answerMatches("$\\frac{1}{2}$", "$\\dfrac{1}{2}$")).toBe(true);
    expect(answerMatches("$\\frac{1}{2}$", "\\frac12")).toBe(true);
    expect(answerMatches("$x^2 + 1$", "$x^{2}+1$")).toBe(true);
  });
  it("still compares math case-sensitively (x ≠ X)", () => {
    expect(answerMatches("$x^2$", "$X^2$")).toBe(false);
  });
  it("matches when only one side carries delimiters", () => {
    // Learner's mathfield emits raw LaTeX; the teacher's answer is wrapped.
    expect(answerMatches("$x^2$", "x^2")).toBe(true);
  });
  it("does not match different formulas", () => {
    expect(answerMatches("$x^2$", "$x^3$")).toBe(false);
  });
  it("treats an empty answer as wrong", () => {
    expect(answerMatches("$x^2$", "")).toBe(false);
    expect(answerMatches("Hà Nội", "")).toBe(false);
  });
});

describe("splitOutsideMath", () => {
  it("splits on comma and semicolon", () => {
    expect(splitOutsideMath("a, b; c")).toEqual(["a", "b", "c"]);
  });
  it("ignores separators inside a math run", () => {
    // A classification answer like "$P(1,2)$" must stay one card.
    expect(splitOutsideMath("$P(1,2)$, $\\{a;b\\}$")).toEqual(["$P(1,2)$", "$\\{a;b\\}$"]);
  });
  it("drops empty segments", () => {
    expect(splitOutsideMath("a,,b, ")).toEqual(["a", "b"]);
  });
});
