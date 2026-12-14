import { describe, expect, it } from "vitest";
import type { QuestionGrade } from "@/lib/quiz-grade";
import { redactAnswerKey } from "@/lib/quiz-redact";

describe("redactAnswerKey", () => {
  it("strips every answer-key field and preserves grade summary fields", () => {
    const results: (QuestionGrade & { audioTranscript?: string | null })[] = [
      {
        questionId: "q-choice",
        correct: false,
        earned: 0,
        points: 2,
        correctOptionIds: ["o1", "o2"],
        explanation: "Because",
        audioTranscript: "Transcript",
      },
      {
        questionId: "q-blank",
        correct: false,
        earned: 0,
        points: 1,
        correctOptionIds: [],
        correctBlanks: [["a", "b"]],
        explanation: "Blank why",
      },
      {
        questionId: "q-match",
        correct: false,
        earned: 0,
        points: 1,
        correctOptionIds: [],
        correctPairs: [{ left: "L", right: "R" }],
      },
      {
        questionId: "q-chart",
        correct: false,
        earned: 0,
        points: 1,
        correctOptionIds: [],
        correctChart: {
          kind: "bar",
          series: [{ label: "S", values: [1, 2] }],
          xLabels: ["X1", "X2"],
          tolerance: 0,
        },
      },
      {
        questionId: "q-class",
        correct: false,
        earned: 0,
        points: 1,
        correctOptionIds: [],
        correctClassification: {
          categories: [{ id: "c1", label: "Cat" }],
          cards: [{ id: "k1", categoryId: "c1" }],
        },
      },
      {
        questionId: "q-order",
        correct: false,
        earned: 0,
        points: 1,
        correctOptionIds: [],
        correctOrdering: ["first", "second"],
      },
    ];

    const redacted = redactAnswerKey(results);

    expect(redacted).toEqual([
      { questionId: "q-choice", correct: false, earned: 0, points: 2, correctOptionIds: [] },
      { questionId: "q-blank", correct: false, earned: 0, points: 1, correctOptionIds: [] },
      { questionId: "q-match", correct: false, earned: 0, points: 1, correctOptionIds: [] },
      { questionId: "q-chart", correct: false, earned: 0, points: 1, correctOptionIds: [] },
      { questionId: "q-class", correct: false, earned: 0, points: 1, correctOptionIds: [] },
      { questionId: "q-order", correct: false, earned: 0, points: 1, correctOptionIds: [] },
    ]);
    for (const item of redacted) {
      expect(item).not.toHaveProperty("correctBlanks");
      expect(item).not.toHaveProperty("correctPairs");
      expect(item).not.toHaveProperty("correctChart");
      expect(item).not.toHaveProperty("correctClassification");
      expect(item).not.toHaveProperty("correctOrdering");
      expect(item).not.toHaveProperty("explanation");
      expect(item).not.toHaveProperty("audioTranscript");
    }
  });

  it("strips answer-key fields from GROUP children while keeping child grade fields", () => {
    const results: QuestionGrade[] = [
      {
        questionId: "q-group",
        correct: false,
        earned: 1,
        points: 3,
        correctOptionIds: [],
        explanation: "Group exp",
        group: {
          children: [
            {
              childId: "c1",
              type: "SINGLE_CHOICE",
              prompt: "P1",
              correct: true,
              earned: 1,
              points: 1,
              explanation: "Child exp",
              correctOptionKeys: ["k1"],
            },
            {
              childId: "c2",
              type: "FILL_BLANK",
              prompt: "P2",
              correct: false,
              earned: 0,
              points: 1,
              correctBlanks: [["ans"]],
            },
            {
              childId: "c3",
              type: "MATCHING",
              prompt: "P3",
              correct: false,
              earned: 0,
              points: 1,
              correctPairs: [{ left: "L", right: "R" }],
            },
            {
              childId: "c4",
              type: "CLASSIFICATION",
              prompt: "P4",
              correct: false,
              earned: 0,
              points: 1,
              correctClassification: { cards: [{ id: "card1", categoryId: "cat1" }] },
            },
            {
              childId: "c5",
              type: "ORDERING",
              prompt: "P5",
              correct: false,
              earned: 0,
              points: 1,
              correctOrdering: ["a", "b"],
            },
          ],
        },
      },
    ];

    const redacted = redactAnswerKey(results);

    expect(redacted).toEqual([
      {
        questionId: "q-group",
        correct: false,
        earned: 1,
        points: 3,
        correctOptionIds: [],
        group: {
          children: [
            {
              childId: "c1",
              type: "SINGLE_CHOICE",
              prompt: "P1",
              correct: true,
              earned: 1,
              points: 1,
            },
            {
              childId: "c2",
              type: "FILL_BLANK",
              prompt: "P2",
              correct: false,
              earned: 0,
              points: 1,
            },
            { childId: "c3", type: "MATCHING", prompt: "P3", correct: false, earned: 0, points: 1 },
            {
              childId: "c4",
              type: "CLASSIFICATION",
              prompt: "P4",
              correct: false,
              earned: 0,
              points: 1,
            },
            { childId: "c5", type: "ORDERING", prompt: "P5", correct: false, earned: 0, points: 1 },
          ],
        },
      },
    ]);
  });
});
