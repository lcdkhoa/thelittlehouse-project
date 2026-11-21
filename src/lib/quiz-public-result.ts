import type { QuestionGrade } from "@/lib/quiz-grade";

/**
 * Ephemeral (non-persisting) grading returns this shape instead of the full
 * `QuestionGrade[]` (H5, D-464): the answer key — correct options, blanks, pairs,
 * chart/classification/ordering keys, group children and explanations — must
 * never reach a guest, a share-link viewer or an anonymous trial submitter. Those
 * paths persist no attempt, so replaying a blank quiz would otherwise harvest it.
 */
export type PublicQuestionResult = {
  questionId: string;
  correct: boolean;
  earned: number;
  points: number;
  correctOptionIds: []; // always empty — keeps the client shape valid
  keyHidden: true;
};

/** Map full grades to the key-free shape. Copies ONLY the four verdict fields. */
export function toPublicResults(results: QuestionGrade[]): PublicQuestionResult[] {
  return results.map((result) => ({
    questionId: result.questionId,
    correct: result.correct,
    earned: result.earned,
    points: result.points,
    correctOptionIds: [],
    keyHidden: true,
  }));
}
