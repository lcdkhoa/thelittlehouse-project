/**
 * FILL_BLANK dropdown payload — the single source of truth for how a blank's
 * option list is built (D-253).
 *
 * A blank may declare `distractors`: WRONG answers offered alongside the correct
 * one, so the learner picks from a list instead of typing — the APTIS reading /
 * grammar gap-fill task. Each blank owns its own list.
 *
 * Because `blankMatches` compares by TEXT, distractors need no change at the
 * grading layer at all: picking one simply fails to match `accept` ⇒ wrong. The
 * same trade-off as MATCHING distractors (D-249), and the same obligation: every
 * option's text must differ from every accepted answer, or a distractor silently
 * becomes a second correct answer. `duplicateBlankOptions` serves validation for
 * exactly that.
 *
 * `distractors` holds only the wrong answers — `assembleBlankOptions` merges
 * `accept[0]` in and shuffles — so a teacher cannot forget to include the correct
 * answer in the list (mirrors `assembleRights` in matching-question.ts).
 *
 * Pure module by design: no "server-only", no React, no Prisma — shared by the
 * serve routes (server) and FillBlankField / QuizEditor (client).
 */

import { answerMatches } from "@/lib/math-answer";

/** One blank's authoring payload as stored at `Question.data.blanks[i]`. */
export interface FillBlank {
  /** Accepted answers. `accept[0]` is the primary one shown in a dropdown. */
  accept: string[];
  /** Wrong answers offered alongside the correct one. Absent/empty ⇒ typed input. */
  distractors?: string[];
}

/** Trim + drop the empty rows a teacher left behind. */
function cleanDistractors(list: string[] | undefined): string[] {
  return (list ?? []).map((d) => d.trim()).filter((d) => d !== "");
}

/** Fisher–Yates (the default for `assembleBlankOptions`). */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Does this blank render as a dropdown? Dropdown-ness is INFERRED from the data —
 * there is deliberately no style enum, so one question can mix typed and picked
 * blanks. One predicate, so the editor chip, the serve strippers and the renderer
 * can never disagree about which blanks are dropdowns.
 */
export function blankIsDropdown(blank: FillBlank | undefined): boolean {
  return cleanDistractors(blank?.distractors).length > 0;
}

/**
 * The option list served to the learner: `accept[0]` + the distractors, shuffled.
 * Returns `null` for a blank with no distractor (⇒ typed input).
 *
 * The shuffle happens HERE, on the server: without it the correct answer would sit
 * at index 0 of the payload and the DOM, readable in DevTools. `shuffleFn` exists
 * only so tests can inject a deterministic order (same contract as
 * `assembleRights`).
 */
export function assembleBlankOptions(
  blank: FillBlank,
  shuffleFn: <T>(a: T[]) => T[] = shuffle,
): string[] | null {
  const distractors = cleanDistractors(blank.distractors);
  if (!distractors.length) return null;
  const primary = (blank.accept[0] ?? "").trim();
  return shuffleFn(primary ? [primary, ...distractors] : distractors);
}

/** `assembleBlankOptions` over a whole question, index-aligned with `blanks`. */
export function serveBlankOptions(
  blanks: FillBlank[],
  shuffleFn: <T>(a: T[]) => T[] = shuffle,
): (string[] | null)[] {
  return blanks.map((b) => assembleBlankOptions(b, shuffleFn));
}

/**
 * The distractor texts validation must reject: one matching an accepted answer (it
 * would become a second correct answer) or matching an earlier distractor.
 * Compared with `answerMatches` — the SAME matcher grading uses — so "flagged as a
 * duplicate" and "graded as correct" can never disagree.
 */
export function duplicateBlankOptions(blank: FillBlank): string[] {
  const distractors = cleanDistractors(blank.distractors);
  const accepted = blank.accept.map((a) => a.trim()).filter((a) => a !== "");
  const bad: string[] = [];
  distractors.forEach((d, i) => {
    const clashesAnswer = accepted.some((a) => answerMatches(a, d));
    const clashesEarlier = distractors.slice(0, i).some((e) => answerMatches(e, d));
    if ((clashesAnswer || clashesEarlier) && !bad.some((b) => answerMatches(b, d))) bad.push(d);
  });
  return bad;
}
