/**
 * Stable feature keys referenced by code (requireFeature / FeatureGate / useFeature).
 * The keys live here for type-safety; which plan unlocks each one lives in the DB
 * (PlanFeature matrix, admin-editable). Keep keys in sync with the seed and the DB.
 */
export const FEATURES = {
  RICH_EDITOR_MATH: "rich_editor_math",
} as const;

export type FeatureKey = (typeof FEATURES)[keyof typeof FEATURES];

/** Canonical plan keys (hierarchical). */
export const PLAN_KEYS = ["free", "premium", "ultra"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
