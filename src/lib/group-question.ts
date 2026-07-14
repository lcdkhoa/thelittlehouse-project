/**
 * GROUP composite question (D-175) — shared pure helpers.
 *
 * A GROUP question is one shared stimulus plus several heterogeneous child
 * sub-exercises. The whole configuration lives in `Question.data.group` (no new
 * tables; children are NOT rows in the Question/QuestionOption tables — their
 * options live inline in JSON). Each child is a "leaf" question of another type.
 *
 * Supported child (leaf) types: SINGLE_CHOICE, MULTIPLE_CHOICE, FILL_BLANK,
 * MATCHING, CLASSIFICATION. TRUE_FALSE (multi-statement wire) and CHART (heavy
 * interactive) and GROUP (no nesting) are intentionally excluded.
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
import { answerMatches, containsMath } from "@/lib/math-answer";

/** Child (leaf) types allowed inside a GROUP. */
export const GROUP_CHILD_TYPES = [
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "FILL_BLANK",
  "MATCHING",
  "CLASSIFICATION",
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
  pairs?: LeafPair[];
  matchPartial?: boolean;
  classification?: ClassificationData;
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
  /** Shared stimulus rendered once above all children. Plain HTML/rich text. */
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
  lefts?: string[];
  leftsMedia?: (LeafPairMedia | null)[];
  rights?: string[];
  rightsMedia?: (LeafPairMedia | null)[];
  classification?: PublicClassificationData;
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

/** Fisher–Yates shuffle. */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Strip a single child's answer key for serving to learners. */
export function stripLeaf(child: GroupChild): PublicLeafPayload {
  const d = child.data ?? {};
  if (child.type === "FILL_BLANK") {
    const blanks = d.blanks ?? [];
    return {
      blankCount: blanks.length,
      mathBlanks: blanks.map((b) => b.accept.some(containsMath)),
    };
  }
  if (child.type === "MATCHING") {
    const pairs = d.pairs ?? [];
    const rights = shuffle(pairs.map((p) => ({ text: p.right, media: p.rightMedia ?? null })));
    return {
      lefts: pairs.map((p) => p.left),
      leftsMedia: pairs.map((p) => p.leftMedia ?? null),
      rights: rights.map((r) => r.text),
      rightsMedia: rights.map((r) => r.media),
    };
  }
  if (child.type === "CLASSIFICATION") {
    return d.classification ? { classification: stripClassification(d.classification) } : {};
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

const norm = (s: string) => s.trim().toLowerCase();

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
    // Same matcher as a top-level FILL_BLANK: math-aware, else case-insensitive.
    const correct =
      blanks.length > 0 &&
      blanks.every((b, i) => b.accept.some((x) => answerMatches(x, given[i] ?? "")));
    return {
      ...base,
      correct,
      earned: correct ? child.points : 0,
      correctBlanks: blanks.map((b) => b.accept),
    };
  }

  if (child.type === "MATCHING") {
    const pairs = d.pairs ?? [];
    const correctCount = pairs.filter((p, i) => norm(given[i] ?? "") === norm(p.right)).length;
    const allCorrect = pairs.length > 0 && correctCount === pairs.length;
    const earned = d.matchPartial
      ? pairs.length
        ? (child.points * correctCount) / pairs.length
        : 0
      : allCorrect
        ? child.points
        : 0;
    return {
      ...base,
      correct: allCorrect,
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
