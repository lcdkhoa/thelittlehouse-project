/**
 * Per-question result snapshot (spec 2026-11-24 §6.4).
 *
 * Every quiz save deletes and re-creates the Question/QuestionOption rows with new
 * ids, so re-grading a stored `answers` map later can no longer resolve an option
 * id back to its text. The submit route therefore freezes, at submit time, what
 * the learner chose next to the answer key — human-readable, in EDITOR order —
 * for the teacher export (sheet "4_B_TungCau").
 *
 * Pure module: no "server-only", no Prisma.
 */

import {
  groupAnswerKey,
  type GroupChild,
  type GroupData,
  type LeafResult,
} from "@/lib/group-question";
import {
  gradeQuestion,
  isChoiceType,
  type GradableOption,
  type GradableQuestion,
} from "@/lib/quiz-grade";

/** One question (or GROUP child) as it appears in the export. */
export type QuestionResult = {
  questionId: string;
  order: string; // "1","2",… in EDITOR order; GROUP children "3.1","3.2"…
  type: string; // question type (child type for GROUP children)
  chosen: string; // what the learner answered, human-readable
  correct: string; // the key, human-readable
  isCorrect: boolean;
};

/** The graded/served question rows plus the ordering the snapshot needs. */
export type SnapshotQuestion = Omit<GradableQuestion, "options"> & {
  sortOrder: number;
  prompt?: string;
  options: (GradableOption & { text: string; sortOrder: number })[];
};

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** 0 → "A", 25 → "Z", 26 → "AA" … */
function letterAt(index: number): string {
  const head = index >= 26 ? letterAt(Math.floor(index / 26) - 1) : "";
  return head + LETTERS.charAt(index % 26);
}

/** Editor order: `sortOrder` asc, ties broken by id (deterministic). */
function sortByEditorOrder(questions: SnapshotQuestion[]): SnapshotQuestion[] {
  return [...questions].sort((a, b) => {
    const delta = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (delta !== 0) return delta;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** A choice question's options in AUTHORED order (never the shuffled display one). */
function sortOptions(options: SnapshotQuestion["options"]): SnapshotQuestion["options"] {
  return [...options].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

/** Authoring GROUP payload of a question, when it has one. */
function groupChildren(q: SnapshotQuestion): GroupChild[] | null {
  const data = q.data as { group?: GroupData } | null | undefined;
  const children = data?.group?.children;
  return Array.isArray(children) ? children : null;
}

/** Label of a child choice option: its letter, or its text for TRUE_FALSE. */
function childOptionLabel(child: GroupChild, index: number, useText: boolean): string {
  if (useText) return child.options?.[index]?.text ?? letterAt(index);
  return letterAt(index);
}

/** Letters/texts of a child's given option INDEX strings, in authored order. */
function childChoiceText(child: GroupChild, given: string[], useText: boolean): string {
  const options = child.options ?? [];
  const indices = given
    .map((value) => Number(value))
    .filter((index) => Number.isInteger(index) && index >= 0 && index < options.length)
    .sort((a, b) => a - b);
  const unique = Array.from(new Set(indices));
  return unique.map((index) => childOptionLabel(child, index, useText)).join(", ");
}

/** Letters/texts of a child's correct options, in authored order. */
function childCorrectText(child: GroupChild, useText: boolean): string {
  return (child.options ?? [])
    .map((option, index) => (option.isCorrect ? childOptionLabel(child, index, useText) : null))
    .filter((label): label is string => label !== null)
    .join(", ");
}

/**
 * `chosen` / `correct` for a choice question: the LETTERS of the picked / correct
 * options in authored order. TRUE_FALSE reads as prose ("Đúng"/"Sai") instead.
 */
function choiceText(
  q: SnapshotQuestion,
  answers: Record<string, string[]>,
): { chosen: string; correct: string } {
  const given = answers[q.id] ?? [];
  const chosen: string[] = [];
  const correct: string[] = [];
  sortOptions(q.options).forEach((option, index) => {
    const label = q.type === "TRUE_FALSE" ? option.text : letterAt(index);
    if (given.includes(option.id)) chosen.push(label);
    if (option.isCorrect) correct.push(label);
  });
  return { chosen: chosen.join(", "), correct: correct.join(", ") };
}

/** Minimal grade shape for the answer-key fields shared by top-level and GROUP children. */
type AnswerKeyGrade = {
  correctBlanks?: string[][] | null;
  correctPairs?: { left: string; right: string }[] | null;
  correctOrdering?: string[] | null;
};

/** Readable answer key for the non-choice types, taken from the grade's fields. */
function readableKey(grade: AnswerKeyGrade): string {
  if (grade.correctBlanks?.length) {
    return grade.correctBlanks.map((accept) => accept[0] ?? "").join("; ");
  }
  if (grade.correctPairs?.length) {
    return grade.correctPairs.map((pair) => `${pair.left} → ${pair.right}`).join("; ");
  }
  if (grade.correctOrdering?.length) {
    return grade.correctOrdering.join(" → ");
  }
  return "";
}

/**
 * Snapshot the graded/served questions into export rows, in EDITOR order.
 *
 * `answers` is the flat submission map (`[qid] → string[]`); a GROUP child's
 * answers live under the composite `"<qid>::<childId>"` key.
 */
export function buildQuestionResults(
  questions: SnapshotQuestion[],
  answers: Record<string, string[]>,
): QuestionResult[] {
  const results: QuestionResult[] = [];

  sortByEditorOrder(questions).forEach((q, index) => {
    const order = String(index + 1);
    const grade = gradeQuestion(q, answers);

    // GROUP (D-175): one row per CHILD, numbered "<parentOrder>.<childIndex>".
    if (q.type === "GROUP") {
      const children = groupChildren(q);
      (grade.group?.children ?? []).forEach((child, childIndex) => {
        const childKey = groupAnswerKey(q.id, child.childId);
        const given = answers[childKey] ?? [];
        const definition =
          children?.find((item) => item.id === child.childId) ?? children?.[childIndex];
        const childType = child.type as string;
        let chosen = given.join("; ");
        let correct = readableKey(child);

        if (definition && (childType === "SINGLE_CHOICE" || childType === "MULTIPLE_CHOICE")) {
          chosen = childChoiceText(definition, given, false);
          correct = childCorrectText(definition, false);
        } else if (definition && childType === "TRUE_FALSE") {
          chosen = childChoiceText(definition, given, true);
          correct = childCorrectText(definition, true);
        }

        results.push({
          questionId: q.id,
          order: `${order}.${childIndex + 1}`,
          type: child.type,
          chosen,
          correct,
          isCorrect: child.correct,
        });
      });
      return;
    }

    // Choice types: letters A, B, C… in authored order — never the served shuffle.
    if (isChoiceType(q.type)) {
      const { chosen, correct } = choiceText(q, answers);
      results.push({
        questionId: q.id,
        order,
        type: q.type,
        chosen,
        correct,
        isCorrect: grade.correct,
      });
      return;
    }

    // Everything else (FILL_BLANK, MATCHING, CHART, CLASSIFICATION, ORDERING…).
    results.push({
      questionId: q.id,
      order,
      type: q.type,
      chosen: (answers[q.id] ?? []).join("; "),
      correct: readableKey(grade),
      isCorrect: grade.correct,
    });
  });

  return results;
}
