import { describe, expect, it } from "vitest";
import {
  computeRubricSum,
  computeEffectiveGrade,
  checkPointsDrift,
  buildPatchBody,
} from "./grading-logic";
import type { AssignmentQuestion } from "@/lib/assignment-questions";

describe("grading-logic", () => {
  describe("computeRubricSum", () => {
    it("sums positive numbers and treats falsy as 0", () => {
      expect(computeRubricSum([5, 10, 0, NaN])).toBe(15);
      expect(computeRubricSum([])).toBe(0);
    });
  });

  describe("computeEffectiveGrade", () => {
    it("uses direct grade when no rubric and no questions", () => {
      expect(computeEffectiveGrade({ grade: 80, scores: [] })).toBe(80);
    });

    it("uses rubric sum when rubric criteria exist", () => {
      expect(
        computeEffectiveGrade({
          grade: 80,
          scores: [10, 20],
          rubric: {
            criteria: [
              { title: "A", maxPoints: 10 },
              { title: "B", maxPoints: 20 },
            ],
          },
        }),
      ).toBe(30);
    });

    it("uses rubric sum when questions exist", () => {
      const q: AssignmentQuestion[] = [
        { id: "q1", prompt: "Q1", type: "ESSAY", maxPoints: 15 },
        { id: "q2", prompt: "Q2", type: "ESSAY", maxPoints: 25 },
      ];
      expect(
        computeEffectiveGrade({
          grade: 80,
          scores: [12, 20],
          questions: q,
        }),
      ).toBe(32);
    });
  });

  describe("checkPointsDrift", () => {
    it("returns false when questions is null or empty", () => {
      expect(checkPointsDrift(null, 100)).toBe(false);
      expect(checkPointsDrift([], 100)).toBe(false);
    });

    it("returns false when questionPointsSum equals maxPoints", () => {
      const q: AssignmentQuestion[] = [
        { id: "q1", prompt: "Q1", type: "ESSAY", maxPoints: 40 },
        { id: "q2", prompt: "Q2", type: "ESSAY", maxPoints: 60 },
      ];
      expect(checkPointsDrift(q, 100)).toBe(false);
    });

    it("returns true when questionPointsSum differs from maxPoints", () => {
      const q: AssignmentQuestion[] = [
        { id: "q1", prompt: "Q1", type: "ESSAY", maxPoints: 40 },
        { id: "q2", prompt: "Q2", type: "ESSAY", maxPoints: 50 },
      ];
      expect(checkPointsDrift(q, 100)).toBe(true);
    });
  });

  describe("buildPatchBody", () => {
    it("builds simple body without rubric", () => {
      const body = buildPatchBody({
        effectiveGrade: 90,
        feedback: "Good work",
        status: "GRADED",
        scores: [],
      });
      expect(body).toEqual({
        grade: 90,
        feedback: "Good work",
        status: "GRADED",
      });
    });

    it("converts empty feedback to null and omits grade/rubricScores when RETURNED", () => {
      const body = buildPatchBody({
        effectiveGrade: 90,
        feedback: "",
        status: "RETURNED",
        rubric: { criteria: [{ title: "Clarity", maxPoints: 10 }] },
        scores: [5],
      });
      expect(body).toEqual({
        feedback: null,
        status: "RETURNED",
      });
      expect(body).not.toHaveProperty("grade");
      expect(body).not.toHaveProperty("rubricScores");
    });

    it("includes rubricScores when rubric criteria exist", () => {
      const body = buildPatchBody({
        effectiveGrade: 25,
        feedback: "Nice",
        status: "GRADED",
        rubric: {
          criteria: [
            { title: "Clarity", maxPoints: 10 },
            { title: "Grammar", maxPoints: 20 },
          ],
        },
        scores: [8, 17],
      });
      expect(body).toEqual({
        grade: 25,
        feedback: "Nice",
        status: "GRADED",
        rubricScores: [
          { title: "Clarity", score: 8 },
          { title: "Grammar", score: 17 },
        ],
      });
    });

    it("includes rubricScores with questionId when questions exist", () => {
      const q: AssignmentQuestion[] = [
        { id: "q1", prompt: "Prompt 1", type: "ESSAY", maxPoints: 10 },
      ];
      const body = buildPatchBody({
        effectiveGrade: 9,
        feedback: "Great",
        status: "GRADED",
        questions: q,
        scores: [9],
      });
      expect(body).toEqual({
        grade: 9,
        feedback: "Great",
        status: "GRADED",
        rubricScores: [
          {
            questionId: "q1",
            title: "Prompt 1",
            score: 9,
          },
        ],
      });
    });
  });
});
