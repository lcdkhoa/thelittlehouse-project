/**
 * Per-type answer matching shared by *every* grader (D-187).
 *
 * A FILL_BLANK / MATCHING is graded in three places — the top-level question
 * (`quiz-grade.ts`), the same type nested as a GROUP child (`group-question.ts`),
 * and the player's own correct/wrong colouring (`FillBlankField`/`MatchingField`).
 * Those used to be three hand-rolled copies, which is how a `trim().toLowerCase()`
 * crept back in next to the math-aware `answerMatches` (D-186). One implementation
 * here; nobody else compares a quiz answer.
 *
 * Pure module by design: no "server-only", no React, no Prisma.
 */

import { answerMatches } from "@/lib/math-answer";

/** One blank's accepted answers (the `|`-joined authoring field, already split). */
export interface GradableBlank {
  accept: string[];
}

/** Does the learner's typed answer satisfy blank `bi`? Math-aware (D-186). */
export function blankMatches(blank: GradableBlank | undefined, given: string): boolean {
  return !!blank && blank.accept.some((a) => answerMatches(a, given));
}

/** FILL_BLANK is all-or-nothing: every blank must match one of its accepted answers. */
export function fillBlankCorrect(blanks: GradableBlank[], given: string[]): boolean {
  return blanks.length > 0 && blanks.every((b, i) => blankMatches(b, given[i] ?? ""));
}

export interface FillBlankGrade {
  correct: boolean;
  earned: number;
  correctCount: number;
}

/**
 * Grade a FILL_BLANK answer. The teacher picks per-gap credit (`blankPartial`) or
 * all-or-nothing; absent ⇒ all-or-nothing, so a stored question keeps its score
 * (D-253).
 *
 * `correct` stays true only when EVERY blank matches, even with partial credit on —
 * the same contract `gradeMatchingPairs` has, and what required in-video
 * checkpoints gate on (`quiz/check` blocks playback on `correct`, not `earned`).
 */
export function gradeFillBlank(
  blanks: GradableBlank[],
  given: string[],
  blankPartial: boolean | undefined,
  points: number,
): FillBlankGrade {
  const correctCount = blanks.filter((b, i) => blankMatches(b, given[i] ?? "")).length;
  const correct = fillBlankCorrect(blanks, given);
  const earned = blankPartial
    ? blanks.length
      ? (points * correctCount) / blanks.length
      : 0
    : correct
      ? points
      : 0;
  return { correct, earned, correctCount };
}

/** The pair fields grading needs (a leaf pair or a top-level pair fits). */
export interface GradablePair {
  left: string;
  right: string;
}

/**
 * Did the learner connect left/pair `i` to the right answer? The learner picks a
 * right by its TEXT, so this is an exact-answer comparison — routed through
 * `answerMatches` so a math-bearing right (`$\dfrac12$` vs `$\frac12$`) still
 * matches and no caller re-implements case folding.
 */
export function pairMatches(expectRight: string | undefined, given: string): boolean {
  return !!expectRight && answerMatches(expectRight, given);
}

export interface MatchingGrade {
  correct: boolean;
  earned: number;
  correctCount: number;
}

/**
 * Grade a MATCHING answer: `given[i]` is the right chosen for pair `i`. The teacher
 * picks partial (per-pair credit) or all-or-nothing.
 */
export function gradeMatchingPairs(
  pairs: GradablePair[],
  given: string[],
  matchPartial: boolean | undefined,
  points: number,
): MatchingGrade {
  const correctCount = pairs.filter((p, i) => pairMatches(p.right, given[i] ?? "")).length;
  const correct = pairs.length > 0 && correctCount === pairs.length;
  const earned = matchPartial
    ? pairs.length
      ? (points * correctCount) / pairs.length
      : 0
    : correct
      ? points
      : 0;
  return { correct, earned, correctCount };
}

export interface OrderingGrade {
  correct: boolean;
  earned: number;
  correctCount: number;
}

/**
 * Grade an ORDERING answer (D-254). The gradable unit is a SLOT: slot `i` is correct iff the
 * text the learner placed there matches `items[i]`.
 *
 * Position is ABSOLUTE, and that is deliberately harsh: a learner whose relative order is
 * perfect but shifted down one slot scores 0, not n-1. Every other `partialCredit` in this
 * codebase awards credit per gradable unit placed correctly (per blank, per pair, per card),
 * and giving the same checkbox a second, cleverer meaning would be a trap for teachers who
 * cannot see which rule applies. See the design doc §3.1 — if you are here to "fix" this,
 * read that section first.
 *
 * `partialCredit` absent ⇒ **ON**, unlike `blankPartial`/`matchPartial` above. Their
 * default-off exists to keep a *stored* question's score unchanged when the flag was added
 * (D-253); ORDERING shipped with the flag from the start, its zod schema defaults it to
 * `true`, and defaulting to off here would make a malformed row score harsher than the
 * schema promises.
 *
 * `correct` stays true only when EVERY slot matches, even with partial credit on — the
 * contract `gradeFillBlank`/`gradeMatchingPairs` share, and what required in-video
 * checkpoints gate on (`quiz/check` blocks playback on `correct`, not `earned`).
 */
export function gradeOrdering(
  items: string[],
  given: string[],
  partialCredit: boolean | undefined,
  points: number,
): OrderingGrade {
  // `answerMatches` already rejects an empty `given` (math-answer.ts:67), so an unfilled slot
  // counts as wrong without a special case. Iterating `items` (not `given`) also means a
  // client that posts extra entries cannot inflate the count.
  const correctCount = items.filter((text, i) => answerMatches(text, given[i] ?? "")).length;
  const correct = items.length > 0 && correctCount === items.length;
  const partial = partialCredit ?? true;
  const earned = partial
    ? items.length
      ? (points * correctCount) / items.length
      : 0
    : correct
      ? points
      : 0;
  return { correct, earned, correctCount };
}
