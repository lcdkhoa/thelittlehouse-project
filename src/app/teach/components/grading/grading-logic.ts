import { questionPointsSum, type AssignmentQuestion } from "@/lib/assignment-questions";
import type { RubricCriterion } from "./types";

export function computeRubricSum(scores: number[]): number {
  return scores.reduce((s, v) => s + (v || 0), 0);
}

export function computeEffectiveGrade({
  grade,
  scores,
  rubric,
  questions,
}: {
  grade: number;
  scores: number[];
  rubric?: { criteria: RubricCriterion[] } | null;
  questions?: AssignmentQuestion[] | null;
}): number {
  const hasQuestions = !!questions?.length;
  if (rubric || hasQuestions) {
    return computeRubricSum(scores);
  }
  return grade;
}

export function checkPointsDrift(
  questions: AssignmentQuestion[] | null | undefined,
  maxPoints: number,
): boolean {
  if (!questions?.length) return false;
  return questionPointsSum(questions) !== maxPoints;
}

export function buildPatchBody({
  effectiveGrade,
  feedback,
  status,
  questions,
  rubric,
  scores,
}: {
  effectiveGrade: number;
  feedback: string;
  status: "GRADED" | "RETURNED";
  questions?: AssignmentQuestion[] | null;
  rubric?: { criteria: RubricCriterion[] } | null;
  scores: number[];
}): Record<string, unknown> {
  if (status === "RETURNED") {
    return {
      feedback: feedback || null,
      status,
    };
  }

  const body: Record<string, unknown> = {
    grade: effectiveGrade,
    feedback: feedback || null,
    status,
  };

  if (questions?.length) {
    body.rubricScores = questions.map((q, i) => ({
      questionId: q.id,
      title: q.prompt.slice(0, 200),
      score: scores[i] ?? 0,
    }));
  } else if (rubric) {
    body.rubricScores = rubric.criteria.map((c, i) => ({
      title: c.title,
      score: scores[i] ?? 0,
    }));
  }

  return body;
}
