/**
 * GROUP composite question (D-175) — shared pure helpers.
 *
 * A GROUP question is one shared stimulus plus several heterogeneous child
 * sub-exercises. The whole configuration lives in `Question.data.group` (no new
 * tables; children are NOT rows in the Question/QuestionOption tables — their
 * options live inline in JSON). Each child is a "leaf" question of another type.
 *
 * Supported child (leaf) types: SINGLE_CHOICE, MULTIPLE_CHOICE, FILL_BLANK,
 * MATCHING, CLASSIFICATION, ORDERING. TRUE_FALSE (multi-statement wire) and CHART
 * (heavy interactive) and GROUP (no nesting) are intentionally excluded.
 *
 * This module owns:
 *   - the `GroupData` / `GroupChild` payload types (authoring shape, zod-validated
 *     in `src/lib/validation.ts`),
 *   - `stripGroup` → the public shape served to learners (answer keys removed),
 *   - the composite answer key `groupAnswerKey(qid, childId)` used to address a
 *     child's answers inside the flat `answers: Record<qid, string[]>` map,
 *   - `gradeLeaf` / `gradeGroup` → the pure server-side grading functions.
 *
 * Pure module by design: no "server-only", no Prisma.
 */

import {
  gradeClassification,
  stripClassification,
  type ClassificationData,
  type MediaKind,
  type PublicClassificationData,
} from "@/lib/classification-question";
import { containsMath } from "@/lib/math-answer";
import { blankIsDropdown, serveBlankOptions } from "@/lib/fill-blank-question";
import { assembleRights, resolveMatchStyle, type MatchStyle } from "@/lib/matching-question";
import { stripOrdering, type OrderingData, type PublicOrderingData } from "@/lib/ordering-question";
import { gradeFillBlank, gradeMatchingPairs, gradeOrdering } from "@/lib/quiz-grade-core";

/** Child (leaf) types allowed inside a GROUP. */
export const GROUP_CHILD_TYPES = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "FILL_BLANK",
  "MATCHING",
  "CLASSIFICATION",
  "ORDERING",
] as const;
export type GroupChildType = (typeof GROUP_CHILD_TYPES)[number];

export function isGroupChildType(t: string): t is GroupChildType {
  return (GROUP_CHILD_TYPES as readonly string[]).includes(t);
}

export interface LeafOption {
  text: string;
  isCorrect: boolean;
  mediaUrl?: string | null;
  mediaKind?: MediaKind | null;
}

export interface LeafBlank {
  accept: string[];
  /** Wrong answers offered beside the correct one ⇒ dropdown blank (D-253). */
  distractors?: string[];
}

export interface LeafPairMedia {
  url: string;
  kind: MediaKind;
}
export interface LeafPair {
  left: string;
  right: string;
  leftMedia?: LeafPairMedia | null;
  rightMedia?: LeafPairMedia | null;
}

/** Per-type payload for a child, mirroring the top-level `Question.data` shape. */
export interface LeafData {
  blanks?: LeafBlank[];
  /** Per-gap credit for a FILL_BLANK child. Absent ⇒ all-or-nothing (D-253). */
  blankPartial?: boolean;
  pairs?: LeafPair[];
  matchPartial?: boolean;
  /** Distractor answers belonging to no pair (D-249). Text only. */
  extraRights?: string[];
  matchStyle?: MatchStyle;
  classification?: ClassificationData;
  ordering?: OrderingData;
}

/** One sub-exercise inside a GROUP — a mini question (no in-video atSeconds). */
export interface GroupChild {
  /** Stable id used to address this child's answers in the wire map. */
  id: string;
  type: GroupChildType;
  prompt: string;
  points: number;
  explanation?: string;
  /** Choice/true-false options, inline (no QuestionOption rows for children). */
  options?: LeafOption[];
  data?: LeafData;
}

/** Full authoring payload stored at `Question.data.group` (answer keys included). */
export interface GroupData {
  /**
   * Shared stimulus rendered once above all children. Plain text with optional
   * `$…$` math, shown via `stimulusToText` + `MathText` (D-455 F1).
   */
  stimulus?: string;
  children: GroupChild[];
}

// ─── Public (answer-key-stripped) shapes ───────────────────────────────────────

export interface PublicLeafOption {
  /** Stable key = the option's index; the wire answer carries these keys. */
  key: string;
  text: string;
  mediaUrl?: string | null;
  mediaKind?: MediaKind | null;
}

/** A child's learner-facing payload (answer key removed) per type. */
export interface PublicLeafPayload {
  options?: PublicLeafOption[];
  blankCount?: number;
  /** Per blank: does its answer key carry math? Drives the learner's math input
   *  (D-183). Only the *shape* of the answer leaks, never its content. */
  mathBlanks?: boolean[];
  /** Per blank: its dropdown options, already shuffled server-side. `null` = the
   *  learner types this blank (D-253). */
  blankOptions?: (string[] | null)[];
  lefts?: string[];
  leftsMedia?: (LeafPairMedia | null)[];
  rights?: string[];
  rightsMedia?: (LeafPairMedia | null)[];
  /** How the learner answers a MATCHING child: connect dots or pick in a dropdown. */
  matchStyle?: MatchStyle;
  classification?: PublicClassificationData;
  ordering?: PublicOrderingData;
}

export interface PublicGroupChild {
  id: string;
  type: GroupChildType;
  prompt: string;
  points: number;
  payload: PublicLeafPayload;
}

export interface PublicGroupData {
  stimulus?: string;
  children: PublicGroupChild[];
}

/** Strip a single child's answer key for serving to learners. */
export function stripLeaf(child: GroupChild): PublicLeafPayload {
  const d = child.data ?? {};
  if (child.type === "FILL_BLANK") {
    const blanks = d.blanks ?? [];
    return {
      blankCount: blanks.length,
      // A dropdown blank needs no math keyboard, so dropdown wins (D-253).
      mathBlanks: blanks.map((b) => !blankIsDropdown(b) && b.accept.some(containsMath)),
      blankOptions: serveBlankOptions(blanks),
    };
  }
  if (child.type === "MATCHING") {
    const pairs = d.pairs ?? [];
    // Right column = the pairs' answers + any distractor (D-249).
    // Style quyết định cột phải có gộp đáp án trùng hay không (dropdown gộp).
    const matchStyle = resolveMatchStyle(d.matchStyle);
    const { rights, rightsMedia } = assembleRights(pairs, d.extraRights, { style: matchStyle });
    return {
      lefts: pairs.map((p) => p.left),
      leftsMedia: pairs.map((p) => p.leftMedia ?? null),
      rights,
      rightsMedia,
      matchStyle,
    };
  }
  if (child.type === "CLASSIFICATION") {
    return d.classification ? { classification: stripClassification(d.classification) } : {};
  }
  if (child.type === "ORDERING") {
    // Stripping IS shuffling: the authored order is the whole answer key (D-254).
    return d.ordering ? { ordering: stripOrdering(d.ordering) } : {};
  }
  // Choice types: serve options with an index key, no isCorrect.
  return {
    options: (child.options ?? []).map((o, i) => ({
      key: String(i),
      text: o.text,
      ...(o.mediaUrl ? { mediaUrl: o.mediaUrl, mediaKind: o.mediaKind ?? null } : {}),
    })),
  };
}

/** Strip the whole GROUP payload for serving to learners. */
export function stripGroup(group: GroupData): PublicGroupData {
  return {
    ...(group.stimulus ? { stimulus: group.stimulus } : {}),
    children: group.children.map((c) => ({
      id: c.id,
      type: c.type,
      prompt: c.prompt,
      points: c.points,
      payload: stripLeaf(c),
    })),
  };
}

// ─── Composite answer addressing ────────────────────────────────────────────────
// A child's answers live in the flat `answers: Record<qid, string[]>` under the
// composite key `"<questionId>::<childId>"`. The player builds these keys; the
// grader reads them.

export function groupAnswerKey(questionId: string, childId: string): string {
  return `${questionId}::${childId}`;
}

// ─── Grading ──────────────────────────────────────────────────────────────────

export interface LeafResult {
  childId: string;
  type: GroupChildType;
  prompt: string;
  correct: boolean;
  earned: number;
  points: number;
  explanation?: string | null;
  /** Answer-key detail for the review overlay (shape depends on type). */
  correctOptionKeys?: string[];
  correctBlanks?: string[][];
  correctPairs?: { left: string; right: string }[];
  correctClassification?: { cards: { id: string; categoryId: string }[] } | null;
  /** ORDERING answer key: the texts in correct order (slot 1 first). */
  correctOrdering?: string[] | null;
}

/** Grade one child (leaf) given its wire answers. Pure; returns points + detail. */
export function gradeLeaf(child: GroupChild, given: string[]): LeafResult {
  const base = {
    childId: child.id,
    type: child.type,
    prompt: child.prompt,
    points: child.points,
    explanation: child.explanation ?? null,
  };
  const d = child.data ?? {};

  if (child.type === "FILL_BLANK") {
    const blanks = d.blanks ?? [];
    // Same grader as a top-level FILL_BLANK (shared, math-aware — D-186/187/253).
    const { correct, earned } = gradeFillBlank(blanks, given, d.blankPartial, child.points);
    return {
      ...base,
      correct,
      earned,
      correctBlanks: blanks.map((b) => b.accept),
    };
  }

  if (child.type === "MATCHING") {
    const pairs = d.pairs ?? [];
    const { correct, earned } = gradeMatchingPairs(pairs, given, d.matchPartial, child.points);
    return {
      ...base,
      correct,
      earned,
      correctPairs: pairs.map((p) => ({ left: p.left, right: p.right })),
    };
  }

  if (child.type === "CLASSIFICATION") {
    const c = d.classification;
    if (!c) return { ...base, correct: false, earned: 0, correctClassification: null };
    const g = gradeClassification(c, given);
    return {
      ...base,
      correct: g.correct,
      earned: child.points * g.fraction,
      correctClassification: {
        cards: c.cards.map((card) => ({ id: card.id, categoryId: card.categoryId })),
      },
    };
  }

  // ORDERING (D-254): `given[i]` is the TEXT placed in slot i. Same grader as a top-level
  // ORDERING question (shared, math-aware).
  //
  // This branch is load-bearing beyond the feature itself: unlike `gradeQuestion`, which
  // guards its fall-through with `!isChoiceType`, this function drops straight into the
  // choice comparison below. An unanswered ORDERING child would hit `correctKeys === []` and
  // `selected === []`, compare equal, and be awarded FULL points.
  if (child.type === "ORDERING") {
    const o = d.ordering;
    if (!o) return { ...base, correct: false, earned: 0, correctOrdering: null };
    const { correct, earned } = gradeOrdering(o.items, given, o.partialCredit, child.points);
    return { ...base, correct, earned, correctOrdering: o.items };
  }

  // Choice types: selected index-keys must equal the correct index-key set.
  const options = child.options ?? [];
  const correctKeys = options
    .map((o, i) => ({ key: String(i), isCorrect: o.isCorrect }))
    .filter((o) => o.isCorrect)
    .map((o) => o.key)
    .sort();
  const selected = [...given].sort();
  const correct =
    correctKeys.length === selected.length && correctKeys.every((k, i) => k === selected[i]);
  return { ...base, correct, earned: correct ? child.points : 0, correctOptionKeys: correctKeys };
}

export interface GroupGradeResult {
  correct: boolean;
  earned: number;
  points: number;
  children: LeafResult[];
}

/**
 * Grade a whole GROUP. `answersFor(childId)` returns the wire answers for a child
 * (the caller resolves the composite key against the submission map). Each child
 * is scored independently and its points summed — the group's points = Σ child
 * points (see `groupPoints`).
 */
export function gradeGroup(
  group: GroupData,
  answersFor: (childId: string) => string[],
): GroupGradeResult {
  const children = group.children.map((c) => gradeLeaf(c, answersFor(c.id)));
  const earned = children.reduce((t, r) => t + r.earned, 0);
  const points = children.reduce((t, r) => t + r.points, 0);
  const correct = children.length > 0 && children.every((r) => r.correct);
  return { correct, earned, points, children };
}

/** A GROUP question's total points = the sum of its children's points. */
export function groupPoints(group: GroupData): number {
  return group.children.reduce((t, c) => t + (c.points ?? 0), 0);
}
