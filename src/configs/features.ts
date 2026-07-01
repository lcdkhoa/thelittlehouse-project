/**
 * Single source of truth for every gated capability. Each feature is declared
 * exactly once with its value type, fail-closed default, and light metadata.
 * WHICH plan unlocks/sets each one lives in the DB (admin-editable); the type
 * and default live here for compile-time safety. Keep keys in sync with the
 * seed and the DB Feature rows.
 */

export type FeatureValueType = "boolean" | "number" | "enum";

export interface FeatureDef {
  /** Stable key — mirrored as a Feature.key row in the DB. */
  key: string;
  type: FeatureValueType;
  /** Fail-closed value: anonymous users, unknown tier, or missing DB row.
   *  MUST equal the free/baseline value. boolean→false, number→free limit, enum→base option. */
  default: boolean | number | string;
  /** enum only — allowed values (a DB value must be one of these). */
  options?: readonly string[];
  /** number only — display unit on /pricing (e.g. "lần", "thiết bị", "MB"). */
  unit?: string;
  category?: string;
}

export const FEATURE_REGISTRY = {
  rich_editor_math: {
    key: "rich_editor_math",
    type: "boolean",
    default: false,
    category: "authoring",
  },
  device_limit: {
    key: "device_limit",
    type: "number",
    default: 2,
    unit: "device",
    category: "account",
  },
  max_courses: {
    key: "max_courses",
    type: "number",
    default: 3,
    unit: "course",
    category: "teaching",
  },
  max_students_per_course: {
    key: "max_students_per_course",
    type: "number",
    default: 30,
    unit: "student",
    category: "teaching",
  },
  quiz_retries: {
    key: "quiz_retries",
    type: "number",
    default: 3,
    unit: "attempt",
    category: "learning",
  },
  autosave: { key: "autosave", type: "boolean", default: false, category: "authoring" },
  quiz_import_docx: {
    key: "quiz_import_docx",
    type: "boolean",
    default: false,
    category: "authoring",
  },
  priority_support: {
    key: "priority_support",
    type: "boolean",
    default: false,
    category: "support",
  },
} as const satisfies Record<string, FeatureDef>;

export type FeatureKey = keyof typeof FEATURE_REGISTRY;

/** Back-compat string-key map: FEATURES.RICH_EDITOR_MATH === "rich_editor_math". */
export const FEATURES = Object.fromEntries(
  Object.values(FEATURE_REGISTRY).map((f) => [f.key.toUpperCase(), f.key]),
) as { [K in FeatureKey as Uppercase<string & K>]: K };

export function featureDef(key: string): FeatureDef | undefined {
  return (FEATURE_REGISTRY as Record<string, FeatureDef>)[key];
}

/** Fail-closed default for a key. Falls back by type when the key is unknown. */
export function registryDefault(key: string): boolean | number | string {
  return featureDef(key)?.default ?? false;
}

/** Canonical plan keys (hierarchical). */
export const PLAN_KEYS = ["free", "premium", "ultra"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
