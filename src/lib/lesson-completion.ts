import type { COMPLETION_RULES } from "./validation";

/**
 * Completion-criteria metadata shared by the teacher editor and the player.
 * Pure (no server-only / no React) so both sides agree on which rules apply to
 * which lesson type and what the per-rule defaults are.
 */

export type CompletionRule = (typeof COMPLETION_RULES)[number];

export const WATCH_END_DEFAULT_PCT = 90;
export const MIN_TIME_DEFAULT_SEC = 30;

/** Rules a teacher may pick for a given lesson type (order = display order). */
export function rulesForType(type: string): CompletionRule[] {
  switch (type) {
    case "READING":
      return ["MANUAL", "SCROLL_END", "MIN_TIME"];
    case "VIDEO":
    case "AUDIO":
      return ["MANUAL", "WATCH_END"];
    case "QUIZ":
      // Quiz completion is always "pass the quiz" (Quiz.passingScore) — not a
      // free choice, so the editor shows the passing-score field instead.
      return ["PASS_QUIZ"];
    case "ASSIGNMENT":
      // Assignment completion is always "submit" — a submission existing marks
      // the lesson complete; grading does not gate completion in v1 (D-135).
      return ["SUBMIT_ASSIGNMENT"];
    default:
      return ["MANUAL"];
  }
}

/** The effective threshold for a rule, falling back to the per-rule default. */
export function effectiveThreshold(rule: string, threshold: number | null | undefined): number {
  if (typeof threshold === "number" && threshold > 0) return threshold;
  if (rule === "WATCH_END") return WATCH_END_DEFAULT_PCT;
  if (rule === "MIN_TIME") return MIN_TIME_DEFAULT_SEC;
  return 0;
}

/** Whether the rule uses the `completionThreshold` field at all. */
export function ruleHasThreshold(rule: string): boolean {
  return rule === "WATCH_END" || rule === "MIN_TIME";
}

/** Unit hint for the threshold input/label: "percent" | "seconds" | null. */
export function thresholdUnit(rule: string): "percent" | "seconds" | null {
  if (rule === "WATCH_END") return "percent";
  if (rule === "MIN_TIME") return "seconds";
  return null;
}

/**
 * The i18n key (+ params) describing what a learner must do to complete a gated
 * lesson — one combined sentence (e.g. watch X% AND answer the questions). The
 * key lives under `courses.actions.*`. Pure so the player can show it anywhere.
 *
 * NO RENDERER as of D-276: the player's inline requirement banner was removed
 * for every lesson type (explaining the task became the teacher's job). Kept —
 * with its i18n keys and tests — because the decision is about *where* the
 * sentence appears, not about the mapping being wrong; a future surface (e.g.
 * a tooltip on the hidden mark-complete button) can pick it straight back up.
 */
export function completionRequirementHint(
  rule: string,
  threshold: number,
  hasRequiredQuiz: boolean,
): { key: string; params?: Record<string, number> } {
  switch (rule) {
    case "WATCH_END": {
      const full = threshold >= 100;
      if (hasRequiredQuiz) {
        return full
          ? { key: "criteriaWatchFullQuiz" }
          : { key: "criteriaWatchQuiz", params: { pct: threshold } };
      }
      return full
        ? { key: "criteriaWatchFull" }
        : { key: "criteriaWatch", params: { pct: threshold } };
    }
    case "MIN_TIME":
      return { key: "criteriaMinTime", params: { secs: threshold } };
    case "SCROLL_END":
      return { key: "criteriaScroll" };
    case "SUBMIT_ASSIGNMENT":
      return { key: "criteriaSubmit" };
    default:
      return { key: "criteriaPending" };
  }
}
