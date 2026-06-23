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
      return ["MANUAL", "WATCH_END"];
    case "QUIZ":
      // Quiz completion is always "pass the quiz" (Quiz.passingScore) — not a
      // free choice, so the editor shows the passing-score field instead.
      return ["PASS_QUIZ"];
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
