/** Behavior-grouped quiz question types (Approach A — quiz type picker). */

import type { QuestionType } from "@/lib/validation";

export type QuestionTypeGroupId =
  | "choose"
  | "type"
  | "pair"
  | "drag"
  | "visual"
  | "structure";

export type QuestionTypeGroupDef = {
  id: QuestionTypeGroupId;
  typeKeys: readonly QuestionType[];
};

/** Canonical order — do not reorder without updating the design spec. */
export const QUESTION_TYPE_GROUP_DEFS = [
  {
    id: "choose",
    typeKeys: ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"],
  },
  { id: "type", typeKeys: ["FILL_BLANK"] },
  { id: "pair", typeKeys: ["MATCHING"] },
  { id: "drag", typeKeys: ["CLASSIFICATION", "ORDERING"] },
  { id: "visual", typeKeys: ["CHART"] },
  { id: "structure", typeKeys: ["GROUP"] },
] as const satisfies readonly QuestionTypeGroupDef[];

/**
 * A type missing from every group would vanish from the picker dialog without a
 * single error — `groupsForTypes` simply never emits it. Make that a compile
 * error instead: if `Exclude` is not `never`, this alias fails its constraint
 * with "Type 'NEW_TYPE' does not satisfy the constraint 'never'" (D-281).
 */
type AssertNever<T extends never> = T;
type GroupedTypeKey = (typeof QUESTION_TYPE_GROUP_DEFS)[number]["typeKeys"][number];
export type _EveryQuestionTypeIsGrouped = AssertNever<Exclude<QuestionType, GroupedTypeKey>>;

export type QuestionTypeGroupView = {
  id: QuestionTypeGroupId;
  typeKeys: QuestionType[];
};

/** Keep group order; keep only types in `allowed`; drop empty groups. */
export function groupsForTypes(allowed: readonly string[]): QuestionTypeGroupView[] {
  const allow = new Set(allowed);
  return QUESTION_TYPE_GROUP_DEFS.map((g) => ({
    id: g.id,
    typeKeys: g.typeKeys.filter((k) => allow.has(k)),
  })).filter((g) => g.typeKeys.length > 0);
}
