import type { COMPLETION_RULES, LessonType } from "./validation";

/**
 * Completion-criteria metadata shared by the teacher editor and the player.
 * Pure (no server-only / no React) so both sides agree on which rules apply to
 * which lesson type and what the per-rule defaults are.
 */

export type CompletionRule = (typeof COMPLETION_RULES)[number];

export const WATCH_END_DEFAULT_PCT = 90;
export const MIN_TIME_DEFAULT_SEC = 30;
/** Dung sai (điểm %) khi so vị trí xem với ngưỡng — thời gian lấy mẫu trễ vài phần mười giây so với thời lượng thật. */
export const WATCH_THRESHOLD_TOLERANCE_PCT = 1;

/**
 * Rules a teacher may pick for a given lesson type (order = display order).
 *
 * `Record<LessonType, …>` on purpose: this used to be a `switch` whose `default`
 * arm returned `["MANUAL"]`, so a NEW lesson type silently offered nothing but
 * "mark complete by hand" — no error anywhere, just a criteria dropdown quietly
 * missing its options. Adding a value to `LESSON_TYPES` is now a compile error
 * here until the new type declares its rules (D-282).
 */
const RULES_BY_TYPE: Record<LessonType, CompletionRule[]> = {
  READING: ["MANUAL", "SCROLL_END", "MIN_TIME"],
  VIDEO: ["MANUAL", "WATCH_END"],
  AUDIO: ["MANUAL", "WATCH_END"],
  // Quiz completion is always "pass the quiz" (Quiz.passingScore) — not a
  // free choice, so the editor shows the passing-score field instead.
  QUIZ: ["PASS_QUIZ"],
  // Assignment completion is always "submit" — a submission existing marks
  // the lesson complete; grading does not gate completion in v1 (D-135).
  ASSIGNMENT: ["SUBMIT_ASSIGNMENT"],
  DISCUSSION: ["MANUAL"],
};

export function rulesForType(type: string): CompletionRule[] {
  // Callers pass a raw string (wire/DB). An unknown one keeps the old defensive
  // fallback; a KNOWN type can no longer reach it.
  return RULES_BY_TYPE[type as LessonType] ?? ["MANUAL"];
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
