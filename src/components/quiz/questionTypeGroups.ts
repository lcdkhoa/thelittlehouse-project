/** Behavior-grouped quiz question types (Approach A — quiz type picker). */

export type QuestionTypeGroupId =
  | "choose"
  | "type"
  | "pair"
  | "drag"
  | "visual"
  | "structure";

export type QuestionTypeGroupDef = {
  id: QuestionTypeGroupId;
  typeKeys: readonly string[];
};

/** Canonical order — do not reorder without updating the design spec. */
export const QUESTION_TYPE_GROUP_DEFS: readonly QuestionTypeGroupDef[] = [
  {
    id: "choose",
    typeKeys: ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"],
  },
  { id: "type", typeKeys: ["FILL_BLANK"] },
  { id: "pair", typeKeys: ["MATCHING"] },
  { id: "drag", typeKeys: ["CLASSIFICATION", "ORDERING"] },
  { id: "visual", typeKeys: ["CHART"] },
  { id: "structure", typeKeys: ["GROUP"] },
];

export type QuestionTypeGroupView = {
  id: QuestionTypeGroupId;
  typeKeys: string[];
};

/** Keep group order; keep only types in `allowed`; drop empty groups. */
export function groupsForTypes(allowed: readonly string[]): QuestionTypeGroupView[] {
  const allow = new Set(allowed);
  return QUESTION_TYPE_GROUP_DEFS.map((g) => ({
    id: g.id,
    typeKeys: g.typeKeys.filter((k) => allow.has(k)),
  })).filter((g) => g.typeKeys.length > 0);
}
