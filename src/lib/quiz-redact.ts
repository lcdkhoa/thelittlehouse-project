import type { QuestionGrade } from "@/lib/quiz-grade";

/** QuestionGrade with optional route-grafted audioTranscript. */
export type SubmittableQuestionGrade = QuestionGrade & {
  audioTranscript?: string | null;
};

/**
 * Strip answer-key fields from graded results when the learner is not yet
 * allowed to review the answer key (required QUIZ that was failed and not
 * previously completed). Preserves score/correctness/points and group child
 * summary fields.
 */
export function redactAnswerKey(
  results: readonly SubmittableQuestionGrade[],
): SubmittableQuestionGrade[] {
  return results.map((r) => ({
    questionId: r.questionId,
    correct: r.correct,
    earned: r.earned,
    points: r.points,
    correctOptionIds: [],
    ...(r.group
      ? {
          group: {
            children: r.group.children.map((c) => ({
              childId: c.childId,
              type: c.type,
              prompt: c.prompt,
              correct: c.correct,
              earned: c.earned,
              points: c.points,
            })),
          },
        }
      : {}),
  }));
}
