import { gradeChart, type ChartData, type ChartKind } from "@/lib/chart-question";
import { gradeClassification, type ClassificationData } from "@/lib/classification-question";
import { gradeGroup, groupAnswerKey, type GroupData, type LeafResult } from "@/lib/group-question";
import { type OrderingData } from "@/lib/ordering-question";
import { gradeFillBlank, gradeMatchingPairs, gradeOrdering } from "@/lib/quiz-grade-core";

/**
 * Pure per-question grading, shared by `/quiz/submit` (grades the whole quiz and
 * persists progress) and `/quiz/check` (grades ONE in-video checkpoint mid-playback
 * so a required question can block the video until answered correctly).
 *
 * Keeping one implementation means every question type grades identically on both
 * paths — the checkpoint route used to hand-roll choice-only grading and rejected
 * everything else, which silently broke FILL_BLANK/MATCHING/CHART/CLASSIFICATION/
 * GROUP checkpoints even though the editor happily lets a teacher timestamp them.
 */

/** The `Question.options` fields grading needs (a Prisma row structurally fits). */
export interface GradableOption {
  id: string;
  isCorrect: boolean;
}

/** The `Question` fields grading needs (a Prisma row structurally fits). */
export interface GradableQuestion {
  id: string;
  type: string;
  points: number;
  explanation?: string | null;
  data?: unknown;
  options: GradableOption[];
}

/** Per-question grade + the answer key the review overlay reveals after submit. */
export interface QuestionGrade {
  questionId: string;
  correct: boolean;
  earned: number;
  points: number;
  correctOptionIds: string[];
  correctBlanks?: string[][];
  correctPairs?: { left: string; right: string }[];
  correctChart?: {
    kind: ChartKind;
    series: { label: string; values: number[] }[];
    xLabels: string[] | null;
    tolerance: number;
  };
  correctClassification?: {
    categories: { id: string; label: string }[];
    cards: { id: string; categoryId: string }[];
  };
  /** ORDERING answer key: the texts in correct order (slot 1 first). */
  correctOrdering?: string[];
  group?: { children: LeafResult[] };
  explanation?: string | null;
}

/** Choice types grade by comparing selected option ids against the correct set. */
const CHOICE_TYPES = new Set(["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"]);

/** True when this type is graded purely from `options` (so it needs some). */
export function isChoiceType(type: string): boolean {
  return CHOICE_TYPES.has(type);
}

/**
 * Grade one question.
 *
 * `answers` is the full submission map, not just this question's slice — a GROUP
 * reads its children under the composite key `"<qid>::<childId>"`.
 */
export function gradeQuestion(
  q: GradableQuestion,
  answers: Record<string, string[]>,
): QuestionGrade {
  const given = answers[q.id] ?? [];
  const data = (q.data ?? {}) as {
    blanks?: { accept: string[] }[];
    blankPartial?: boolean;
    pairs?: { left: string; right: string }[];
    matchPartial?: boolean;
    chart?: ChartData;
    classification?: ClassificationData;
    ordering?: OrderingData;
    group?: GroupData;
  };

  // Fill-in-the-blank: every blank must match one of its accepted answers
  // (plain text: case-insensitive + trimmed; math: LaTeX-normalized, D-183).
  // All-or-nothing unless the teacher turned on per-gap credit (D-253).
  if (q.type === "FILL_BLANK") {
    const blanks = data.blanks ?? [];
    const { correct, earned } = gradeFillBlank(blanks, given, data.blankPartial, q.points);
    return {
      questionId: q.id,
      correct,
      earned,
      points: q.points,
      correctOptionIds: [],
      correctBlanks: blanks.map((b) => b.accept),
      explanation: q.explanation,
    };
  }

  // Matching: answer[i] is the chosen right for left/pair i. Teacher picks
  // partial (per-pair credit) or all-or-nothing.
  if (q.type === "MATCHING") {
    const pairs = data.pairs ?? [];
    const { correct, earned } = gradeMatchingPairs(pairs, given, data.matchPartial, q.points);
    return {
      questionId: q.id,
      correct,
      earned,
      points: q.points,
      correctOptionIds: [],
      correctPairs: pairs,
      explanation: q.explanation,
    };
  }

  // Interactive chart (D-141): answers[qid][i] is a JSON-encoded part
  // {"label","values"}. Cell-based grading (values ± tolerance, labels by
  // content) lives in the pure helper; partial credit per the teacher config.
  if (q.type === "CHART" && data.chart) {
    const g = gradeChart(data.chart, given);
    return {
      questionId: q.id,
      correct: g.correct,
      earned: q.points * g.fraction,
      points: q.points,
      correctOptionIds: [],
      // Answer key for the review overlay (correct vs given).
      correctChart: {
        kind: data.chart.kind,
        series: data.chart.series,
        xLabels: data.chart.xLabels ?? null,
        tolerance: data.chart.tolerance ?? 2,
      },
      explanation: q.explanation,
    };
  }

  // Classification (D-175): answers[qid][i] is a JSON-encoded placement
  // {"card","cat"}. Card-based grading; partial credit per teacher config.
  if (q.type === "CLASSIFICATION" && data.classification) {
    const g = gradeClassification(data.classification, given);
    return {
      questionId: q.id,
      correct: g.correct,
      earned: q.points * g.fraction,
      points: q.points,
      correctOptionIds: [],
      // Answer key for the review overlay (each card's correct category).
      correctClassification: {
        categories: data.classification.categories,
        cards: data.classification.cards.map((c) => ({ id: c.id, categoryId: c.categoryId })),
      },
      explanation: q.explanation,
    };
  }

  // Ordering (D-254): answers[qid][i] is the TEXT the learner placed in slot i.
  // Slot-based grading by ABSOLUTE position; partial credit per teacher config.
  if (q.type === "ORDERING" && data.ordering) {
    const items = data.ordering.items;
    const { correct, earned } = gradeOrdering(items, given, data.ordering.partialCredit, q.points);
    return {
      questionId: q.id,
      correct,
      earned,
      points: q.points,
      correctOptionIds: [],
      // Answer key for the review reveal: the texts in correct order (D-216).
      correctOrdering: items,
      explanation: q.explanation,
    };
  }

  // Group (D-175): a composite of heterogeneous children. Each child's answers
  // live under the composite wire key "<qid>::<childId>"; grade per-child and
  // sum. q.points was stored as Σ child points (see the quiz PUT route), so the
  // caller's `totalPoints += q.points` is already the group's total.
  if (q.type === "GROUP" && data.group) {
    const g = gradeGroup(data.group, (childId) => answers[groupAnswerKey(q.id, childId)] ?? []);
    return {
      questionId: q.id,
      correct: g.correct,
      earned: g.earned,
      points: q.points,
      correctOptionIds: [],
      group: { children: g.children },
      explanation: q.explanation,
    };
  }

  // A CHART/CLASSIFICATION/ORDERING/GROUP question that reached here is missing its
  // required `data` payload (save-time zod validation normally prevents this —
  // see quizQuestionSchema — but corrupted rows, direct DB edits, or a write
  // path that bypasses that schema could still produce one). Falling through to
  // the choice comparison below would compare two empty arrays and mark an
  // unanswered question "correct" for full points, so grade it wrong instead.
  if (!isChoiceType(q.type)) {
    return {
      questionId: q.id,
      correct: false,
      earned: 0,
      points: q.points,
      correctOptionIds: [],
      explanation: q.explanation,
    };
  }

  // Choice types: selected option ids must equal the correct set.
  const correctIds = q.options
    .filter((o) => o.isCorrect)
    .map((o) => o.id)
    .sort();
  const selected = [...given].sort();
  const correct =
    correctIds.length === selected.length && correctIds.every((cid, i) => cid === selected[i]);
  return {
    questionId: q.id,
    correct,
    earned: correct ? q.points : 0,
    points: q.points,
    correctOptionIds: correctIds,
    explanation: q.explanation,
  };
}
