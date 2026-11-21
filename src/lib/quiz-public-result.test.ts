import { describe, expect, it } from "vitest";

import type { QuestionGrade } from "@/lib/quiz-grade";
import { toPublicResults } from "@/lib/quiz-public-result";

/**
 * Every key at any depth of a JSON-ish value.
 */
function collectKeys(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, out);
  } else if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      out.push(key);
      collectKeys(nested, out);
    }
  }
  return out;
}

/** Every value stored under `key`, at any depth. */
function collectValuesForKey(value: unknown, key: string, out: unknown[] = []): unknown[] {
  if (Array.isArray(value)) {
    for (const item of value) collectValuesForKey(item, key, out);
  } else if (value && typeof value === "object") {
    for (const [entryKey, nested] of Object.entries(value as Record<string, unknown>)) {
      if (entryKey === key) out.push(nested);
      collectValuesForKey(nested, key, out);
    }
  }
  return out;
}

/** The field names that constitute an answer key on a graded question. */
const ANSWER_KEY_FIELDS = [
  "correctBlanks",
  "correctPairs",
  "correctChart",
  "correctClassification",
  "correctOrdering",
  "explanation",
  "group",
  "children",
];

// One graded question per type, each carrying its own answer-key payload.
// The chart/group payloads embed unions from the grading libs, hence the cast.
const graded = [
  {
    questionId: "que-choice",
    correct: true,
    earned: 1,
    points: 1,
    correctOptionIds: ["a"],
    explanation: "because a",
  },
  {
    questionId: "que-blank",
    correct: false,
    earned: 0,
    points: 2,
    correctOptionIds: [],
    correctBlanks: [["4"], ["5"]],
    explanation: "blanks",
  },
  {
    questionId: "que-match",
    correct: true,
    earned: 1,
    points: 1,
    correctOptionIds: [],
    correctPairs: [{ left: "L1", right: "R1" }],
    explanation: "pairs",
  },
  {
    questionId: "que-chart",
    correct: false,
    earned: 0.5,
    points: 1,
    correctOptionIds: [],
    correctChart: {
      kind: "bar",
      series: [{ label: "S", values: [1, 2, 3] }],
      xLabels: ["x", "y", "z"],
      tolerance: 2,
    },
    explanation: "chart",
  },
  {
    questionId: "que-classify",
    correct: true,
    earned: 1,
    points: 1,
    correctOptionIds: [],
    correctClassification: {
      categories: [{ id: "cat1", label: "A" }],
      cards: [{ id: "card1", categoryId: "cat1" }],
    },
    explanation: "classification",
  },
  {
    questionId: "que-order",
    correct: true,
    earned: 1,
    points: 1,
    correctOptionIds: [],
    correctOrdering: ["first", "second"],
    explanation: "ordering",
  },
  {
    questionId: "que-group",
    correct: false,
    earned: 0,
    points: 3,
    correctOptionIds: [],
    group: {
      children: [
        {
          questionId: "que-group::c1",
          correct: true,
          earned: 1,
          points: 1,
          correctOptionIds: ["g1"],
          explanation: "child choice",
        },
        {
          questionId: "que-group::c2",
          correct: false,
          earned: 0,
          points: 1,
          correctOptionIds: [],
          correctBlanks: [["x"]],
          explanation: "child blank",
        },
      ],
    },
    explanation: "group",
  },
] as unknown as QuestionGrade[];

describe("toPublicResults", () => {
  it("keeps only questionId, correct, earned, points and marks keyHidden", () => {
    const publicResults = toPublicResults(graded);

    expect(publicResults).toHaveLength(graded.length);
    for (const [i, result] of publicResults.entries()) {
      expect(Object.keys(result).sort()).toEqual([
        "correct",
        "correctOptionIds",
        "earned",
        "keyHidden",
        "points",
        "questionId",
      ]);
      expect(result.questionId).toBe(graded[i].questionId);
      expect(result.correct).toBe(graded[i].correct);
      expect(result.earned).toBe(graded[i].earned);
      expect(result.points).toBe(graded[i].points);
      expect(result.correctOptionIds).toEqual([]);
      expect(result.keyHidden).toBe(true);
    }
  });

  it("never leaks an answer-key field at any depth", () => {
    const publicResults = toPublicResults(graded);

    const keys = collectKeys(publicResults);
    for (const field of ANSWER_KEY_FIELDS) expect(keys).not.toContain(field);

    const optionIdLists = collectValuesForKey(publicResults, "correctOptionIds");
    expect(optionIdLists.length).toBe(publicResults.length);
    for (const ids of optionIdLists) expect(ids).toEqual([]);
  });
});
