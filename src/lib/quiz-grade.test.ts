import { describe, expect, it } from "vitest";
import { gradeQuestion, isChoiceType, type GradableQuestion } from "./quiz-grade";
import { encodeClassificationPlacement } from "./classification-question";
import { encodeChartAnswerPart } from "./chart-question";
import { groupAnswerKey } from "./group-question";

const base = (overrides: Partial<GradableQuestion>): GradableQuestion => ({
  id: "q1",
  type: "SINGLE_CHOICE",
  points: 10,
  options: [],
  ...overrides,
});

describe("isChoiceType", () => {
  it("recognizes the three choice types and rejects everything else", () => {
    expect(isChoiceType("SINGLE_CHOICE")).toBe(true);
    expect(isChoiceType("MULTIPLE_CHOICE")).toBe(true);
    expect(isChoiceType("TRUE_FALSE")).toBe(true);
    expect(isChoiceType("FILL_BLANK")).toBe(false);
    expect(isChoiceType("CHART")).toBe(false);
  });
});

describe("gradeQuestion — choice types", () => {
  const q = base({
    type: "SINGLE_CHOICE",
    options: [
      { id: "a", isCorrect: false },
      { id: "b", isCorrect: true },
    ],
  });

  it("awards full points for the exact correct set", () => {
    const g = gradeQuestion(q, { q1: ["b"] });
    expect(g.correct).toBe(true);
    expect(g.earned).toBe(10);
    expect(g.correctOptionIds).toEqual(["b"]);
  });

  it("is order-independent for MULTIPLE_CHOICE", () => {
    const mc = base({
      type: "MULTIPLE_CHOICE",
      options: [
        { id: "a", isCorrect: true },
        { id: "b", isCorrect: true },
        { id: "c", isCorrect: false },
      ],
    });
    expect(gradeQuestion(mc, { q1: ["b", "a"] }).correct).toBe(true);
  });

  it("rejects a partial selection (missing one correct option)", () => {
    const mc = base({
      type: "MULTIPLE_CHOICE",
      options: [
        { id: "a", isCorrect: true },
        { id: "b", isCorrect: true },
      ],
    });
    expect(gradeQuestion(mc, { q1: ["a"] }).correct).toBe(false);
  });

  it("rejects an extra/wrong option even if all correct ones are present", () => {
    const mc = base({
      type: "MULTIPLE_CHOICE",
      options: [
        { id: "a", isCorrect: true },
        { id: "b", isCorrect: false },
      ],
    });
    expect(gradeQuestion(mc, { q1: ["a", "b"] }).correct).toBe(false);
  });

  it("treats an unanswered question (no key in the answers map) as wrong", () => {
    const g = gradeQuestion(q, {});
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
  });
});

describe("gradeQuestion — FILL_BLANK", () => {
  it("grades all-or-nothing across blanks, math-aware", () => {
    const q = base({
      type: "FILL_BLANK",
      data: { blanks: [{ accept: ["4", "four"] }, { accept: ["$3x^2$"] }] },
    });
    expect(gradeQuestion(q, { q1: ["four", "$3x^{2}$"] }).correct).toBe(true);
    expect(gradeQuestion(q, { q1: ["four", "$3x^3$"] }).correct).toBe(false);
  });

  it("is never correct when data.blanks is missing (malformed question)", () => {
    const q = base({ type: "FILL_BLANK", data: {} });
    const g = gradeQuestion(q, { q1: [] });
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
  });
});

describe("gradeQuestion — MATCHING", () => {
  it("supports partial credit per data.matchPartial", () => {
    const q = base({
      type: "MATCHING",
      points: 30,
      data: {
        matchPartial: true,
        pairs: [
          { left: "VN", right: "Hanoi" },
          { left: "FR", right: "Paris" },
          { left: "JP", right: "Tokyo" },
        ],
      },
    });
    const g = gradeQuestion(q, { q1: ["Hanoi", "Paris", "Berlin"] });
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(20);
  });
});

describe("gradeQuestion — CHART", () => {
  it("grades via gradeChart when data.chart is present", () => {
    const q = base({
      type: "CHART",
      points: 10,
      data: {
        chart: {
          kind: "PIE",
          tasks: { values: true, labels: false },
          tolerance: 2,
          partialCredit: false,
          step: 1,
          series: [{ label: "A", values: [50] }],
        },
      },
    });
    const g = gradeQuestion(q, { q1: [encodeChartAnswerPart({ values: [50] })] });
    expect(g.correct).toBe(true);
    expect(g.earned).toBe(10);
    expect(g.correctChart?.tolerance).toBe(2);
  });

  it("grades wrong (never full points) when data.chart is missing/malformed", () => {
    // Save-time zod validation (quizQuestionSchema) normally guarantees CHART
    // questions carry `data.chart`, but corrupted rows or a write path that
    // bypasses that schema could still produce one — this must not silently
    // fall through to the choice-comparison path and reward an empty answer.
    const q = base({ id: "q1", type: "CHART", points: 10, data: {} });
    const g = gradeQuestion(q, {});
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
  });

  it("grades wrong when data.classification is missing/malformed", () => {
    const q = base({ id: "q1", type: "CLASSIFICATION", points: 10, data: {} });
    const g = gradeQuestion(q, {});
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
  });

  it("grades wrong when data.group is missing/malformed", () => {
    const q = base({ id: "q1", type: "GROUP", points: 10, data: {} });
    const g = gradeQuestion(q, {});
    expect(g.correct).toBe(false);
    expect(g.earned).toBe(0);
  });
});

describe("gradeQuestion — CLASSIFICATION", () => {
  it("grades via gradeClassification when data.classification is present", () => {
    const q = base({
      type: "CLASSIFICATION",
      points: 4,
      data: {
        classification: {
          categories: [
            { id: "x", label: "X" },
            { id: "y", label: "Y" },
          ],
          cards: [
            { id: "k1", categoryId: "x" },
            { id: "k2", categoryId: "y" },
          ],
          partialCredit: false,
        },
      },
    });
    const g = gradeQuestion(q, {
      q1: [
        encodeClassificationPlacement("k1", "x"),
        encodeClassificationPlacement("k2", "y"),
      ],
    });
    expect(g.correct).toBe(true);
    expect(g.earned).toBe(4);
  });
});

describe("gradeQuestion — GROUP", () => {
  it("reads children under the composite wire key and sums their points", () => {
    const q = base({
      type: "GROUP",
      points: 3,
      data: {
        group: {
          children: [
            {
              id: "c1",
              type: "SINGLE_CHOICE",
              prompt: "Pick B",
              points: 2,
              options: [
                { text: "A", isCorrect: false },
                { text: "B", isCorrect: true },
              ],
            },
            {
              id: "c2",
              type: "FILL_BLANK",
              prompt: "2+2=<1>",
              points: 1,
              data: { blanks: [{ accept: ["4"] }] },
            },
          ],
        },
      },
    });
    const answers = {
      [groupAnswerKey("q1", "c1")]: ["1"],
      [groupAnswerKey("q1", "c2")]: ["4"],
    };
    const g = gradeQuestion(q, answers);
    expect(g.correct).toBe(true);
    expect(g.earned).toBe(3);
    expect(g.group?.children).toHaveLength(2);
  });
});
