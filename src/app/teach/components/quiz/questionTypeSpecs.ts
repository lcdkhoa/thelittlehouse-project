/**
 * ONE table describing everything the quiz editor needs to know per question type
 * (D-281).
 *
 * Before this existed the knowledge was scattered across eleven hand-written
 * `if (q.type === …)` chains inside `QuizEditor.tsx` — the save() validator, the
 * three save-button gates, the payload's `options`/`data` ternaries, the GROUP
 * child validator + serializer, and the picker's lock rules. A new type that
 * missed one of them did not fail loudly: it produced errors keyed to fields its
 * editor never renders, so the teacher saw "save failed, check the red fields"
 * with nothing marked red (the D-254 ORDERING bug, twice).
 *
 * The table is `Record<QuestionType, …>`, so a type added to `QUESTION_TYPES`
 * without an entry here is a COMPILE ERROR, not a silent authoring dead end.
 */

import { FEATURES } from "@/configs/features";
import { duplicateBlankOptions } from "@/lib/fill-blank-question";
import { duplicateRightTexts } from "@/lib/matching-question";
import { duplicateItemTexts } from "@/lib/ordering-question";
import type { GroupChildType } from "@/lib/group-question";
import type { QuestionType } from "@/lib/validation";
import { chartDraftIssues, toWireChart } from "../ChartQuestionFields";
import {
  blankMarkers,
  cid,
  classificationValid,
  fillBlankValid,
  serializeClassification,
  serializeExtraRights,
  serializeFillBlank,
  serializeMatching,
  serializeOrdering,
  serializePairs,
  withAudioSettings,
  type Question,
  type TFn,
} from "./questionDraft";

/**
 * Field errors for one question, keyed by the suffix the editor renders against
 * (`options`, `blank_0`, `pair_1_left`, …). The caller prefixes `q_<index>_`.
 */
export type QuestionFieldErrors = Record<string, string>;

/**
 * The wire shape of a GROUP child. Spelled out rather than inferred because
 * GROUP's `serializeData` calls `serializeChild`, which reads the table — an
 * explicit return type is what breaks that inference cycle.
 */
export type WireChildPayload = {
  id: string;
  type: QuestionType;
  prompt: string;
  points: number;
  explanation: string | undefined;
  options: {
    text: string;
    isCorrect: boolean;
    mediaUrl: string | null;
    mediaKind: string | null;
  }[];
  data: object | undefined;
};

export type QuestionTypeSpec = {
  /**
   * Does this type answer through `options`? Choice types send their option
   * array; everything else stores its answer key in `data` and sends `[]`.
   */
  usesOptions: boolean;
  /** May this type be a GROUP child? Cross-checked against GROUP_CHILD_TYPES below. */
  canBeGroupChild: boolean;
  /** Entitlement key gating authoring of this type; null = free on every plan. */
  feature: string | null;
  /**
   * A draft so broken the server would reject it — disables Save outright and
   * flags the card even while collapsed. Distinct from `validate`, which lists
   * every field error once the teacher actually presses Save.
   */
  blocksSave: (q: Question) => boolean;
  /** Field errors for this question (prompt is checked by the caller, for all types). */
  validate: (q: Question, t: TFn) => QuestionFieldErrors;
  /** Is this draft usable as a GROUP child? (prompt is checked by `childValid`) */
  childValid: (c: Question) => boolean;
  /** This type's `data` payload; audio settings are folded in by the caller. */
  serializeData: (q: Question) => object | undefined;
};

/** Shared by SINGLE_CHOICE / MULTIPLE_CHOICE / TRUE_FALSE — the option-list rules. */
function validateChoice(q: Question, t: TFn): QuestionFieldErrors {
  const errors: QuestionFieldErrors = {};
  if (q.options.length < 2) {
    errors.options = t("teach.quiz.validation.optionsMin");
  }
  q.options.forEach((o, oi) => {
    if (o.text.trim() === "") {
      errors[`option_${oi}`] = t("teach.quiz.validation.optionRequired");
    }
  });
  if (!q.options.some((o) => o.isCorrect)) {
    errors.correct = t("teach.quiz.validation.correctRequired");
  }
  return errors;
}

function choiceChildValid(c: Question): boolean {
  return (
    c.options.length >= 2 &&
    c.options.every((o) => o.text.trim() !== "") &&
    c.options.some((o) => o.isCorrect)
  );
}

/** ≥2 sentences, none colliding under answerMatches — mirrors orderingDataSchema. */
function orderingBroken(q: Question): boolean {
  return q.ordering.items.length < 2 || duplicateItemTexts(q.ordering.items).length > 0;
}

const CHOICE_SPEC = {
  usesOptions: true,
  feature: null,
  blocksSave: () => false,
  validate: validateChoice,
  childValid: choiceChildValid,
  serializeData: () => undefined,
} as const;

export const QUESTION_TYPE_SPECS = {
  SINGLE_CHOICE: { ...CHOICE_SPEC, canBeGroupChild: true },
  MULTIPLE_CHOICE: { ...CHOICE_SPEC, canBeGroupChild: true },
  // Not offered as a GROUP child, so its `childValid` is unreachable; it keeps the
  // choice rules anyway so the fallback stays what it always was.
  TRUE_FALSE: { ...CHOICE_SPEC, canBeGroupChild: false },

  FILL_BLANK: {
    usesOptions: false,
    canBeGroupChild: true,
    feature: null,
    blocksSave: (q) => !fillBlankValid(q),
    validate: (q, t) => {
      const errors: QuestionFieldErrors = {};
      const nums = blankMarkers(q.prompt);
      const n = q.blanks.length;
      const sorted = [...nums].sort((a, b) => a - b);
      const ok = nums.length === n && sorted.every((v, i) => v === i + 1);
      /* v8 ignore start -- `ok` is the same check as fillBlankValid(q), whose
         negation is exactly what makes this type block saving; blocksSave already
         disables every path that can reach save() (the Save button itself, the
         autosave effect, and the Ctrl+S handler all gate on it), so `!ok` can
         never be true by the time this code runs. */
      if (!ok) {
        errors.prompt = t("teach.quiz.blankMismatch", { markers: nums.length, blanks: n });
      }
      /* v8 ignore stop */
      q.blanks.forEach((b, bi) => {
        if (b.accept.trim() === "") {
          errors[`blank_${bi}`] = t("teach.quiz.validation.blankRequired");
        } else if (
          duplicateBlankOptions({
            accept: b.accept
              .split("|")
              .map((s) => s.trim())
              .filter(Boolean),
            distractors: b.distractors,
          }).length
        ) {
          // Mirrors the server refine — a distractor equal to an accepted answer
          // would grade as correct (D-253).
          errors[`blank_${bi}`] = t("teach.quiz.blankDistractorDuplicate");
        }
      });
      return errors;
    },
    childValid: (c) => fillBlankValid(c) && c.blanks.every((b) => b.accept.trim() !== ""),
    serializeData: (q) => serializeFillBlank(q),
  },

  MATCHING: {
    usesOptions: false,
    canBeGroupChild: true,
    feature: null,
    blocksSave: () => false,
    validate: (q, t) => {
      const errors: QuestionFieldErrors = {};
      /* v8 ignore start -- q.pairs can never have <2 entries: baseQuestionFields
         defaults to 2 pairs, mapWireQuestion falls back to base.pairs whenever
         the wire data has <2, and the remove-pair button is disabled at
         length<=2 — so this only guards a shape that can't occur via any path. */
      if (q.pairs.length < 2) {
        errors.pairs = t("teach.quiz.validation.pairsMin");
      }
      /* v8 ignore stop */
      q.pairs.forEach((p, pi) => {
        if (p.left.trim() === "") {
          errors[`pair_${pi}_left`] = t("teach.quiz.validation.pairLeftRequired");
        }
        if (p.right.trim() === "") {
          errors[`pair_${pi}_right`] = t("teach.quiz.validation.pairRightRequired");
        }
      });
      // Distractors must not repeat a correct answer or each other (D-249):
      // answers are matched by TEXT, so a duplicate would silently turn a
      // distractor into a correct answer. Same helper the server validates with,
      // so the client and the API can never disagree about what is legal.
      if (
        duplicateRightTexts(serializePairs(q.pairs), serializeExtraRights(q.extraRights)).length
      ) {
        errors.extraRights = t("teach.quiz.extraRightDuplicate");
      }
      return errors;
    },
    childValid: (c) =>
      c.pairs.length >= 2 && c.pairs.every((p) => p.left.trim() !== "" && p.right.trim() !== ""),
    serializeData: (q) => serializeMatching(q),
  },

  CHART: {
    usesOptions: false,
    canBeGroupChild: false,
    feature: FEATURES.INTERACTIVE_CHART,
    blocksSave: (q) => chartDraftIssues(q.chart).length > 0,
    validate: (q, t): QuestionFieldErrors => {
      void t;
      const issues = chartDraftIssues(q.chart);
      /* v8 ignore start -- identical to `blocksSave`, which already disables every
         path to save() (button/autosave/Ctrl+S) whenever any CHART question has
         issues, so issues.length can never be >0 by the time this runs. */
      return issues.length > 0 ? { chart: issues.join(", ") } : {};
      /* v8 ignore stop */
    },
    // Unreachable: CHART is not a GROUP child type. Keeps the old choice fallback.
    childValid: choiceChildValid,
    serializeData: (q) => ({ chart: toWireChart(q.chart) }),
  },

  CLASSIFICATION: {
    usesOptions: false,
    canBeGroupChild: true,
    feature: FEATURES.INTERACTIVE_CLASSIFICATION,
    blocksSave: () => false,
    validate: (q, t): QuestionFieldErrors =>
      classificationValid(q.classification)
        ? {}
        : { classification: t("teach.quiz.classification.invalid") },
    childValid: (c) => classificationValid(c.classification),
    serializeData: (q) => ({ classification: serializeClassification(q.classification) }),
  },

  ORDERING: {
    usesOptions: false,
    canBeGroupChild: true,
    // Reuses the drag-and-drop key rather than minting a new one (D-254).
    feature: FEATURES.INTERACTIVE_CLASSIFICATION,
    blocksSave: orderingBroken,
    validate: (q, t): QuestionFieldErrors => {
      // Items reach here already trimmed and non-empty via splitOrderingLines, so
      // "≥2 sentences, no collisions" is the whole contract.
      const dupes = duplicateItemTexts(q.ordering.items);
      if (q.ordering.items.length < 2) {
        return { ordering: t("teach.quiz.ordering.minItemsError") };
      }
      if (dupes.length) {
        return { ordering: t("teach.quiz.ordering.duplicateError", { items: dupes.join(", ") }) };
      }
      return {};
    },
    childValid: (c) => !orderingBroken(c),
    serializeData: (q) => ({ ordering: serializeOrdering(q.ordering) }),
  },

  GROUP: {
    usesOptions: false,
    canBeGroupChild: false,
    feature: FEATURES.QUESTION_GROUPS,
    blocksSave: () => false,
    validate: (q, t): QuestionFieldErrors => {
      if (q.group.children.length < 1) return { group: t("teach.quiz.group.childrenMin") };
      if (!q.group.children.every(childValid)) return { group: t("teach.quiz.group.childInvalid") };
      return {};
    },
    // Unreachable: nesting a GROUP inside a GROUP is not allowed.
    childValid: choiceChildValid,
    serializeData: (q): object => ({
      group: {
        stimulus: q.group.stimulus.trim() || undefined,
        children: q.group.children.map(serializeChild),
      },
    }),
  },
} as const satisfies Record<QuestionType, QuestionTypeSpec>;

/** The types whose answer is authored as a plain option list — derived, not listed. */
export type ChoiceQuestionType = {
  [K in QuestionType]: (typeof QUESTION_TYPE_SPECS)[K]["usesOptions"] extends true ? K : never;
}[QuestionType];

/**
 * Put this in the FALLBACK arm of a per-type render chain. The arms above narrow
 * `q.type`; if a new type arrives without its own arm, what reaches here no
 * longer fits `ChoiceQuestionType` and the call stops compiling — instead of the
 * new type silently rendering an option list it does not use (the D-187 bug).
 * Returns null so it can sit inside JSX and draw nothing.
 */
export function assertChoiceFallback(type: ChoiceQuestionType): null {
  void type;
  return null;
}

/**
 * Same guard for the GROUP-CHILD render chain, whose fallback legitimately also
 * receives the types that can never BE a child (their arm is unreachable). A new
 * child-capable type that forgets its own arm is not in this union ⇒ compile error.
 */
export type GroupChildFallbackType = ChoiceQuestionType | Exclude<QuestionType, GroupChildType>;
export function assertGroupChildFallback(type: GroupChildFallbackType): null {
  void type;
  return null;
}

/**
 * The feature keys the picker must resolve to decide which type cards are locked.
 * Derived from the table, so a new type gated on a NEW feature makes the lookup
 * in `QuizEditor` fail to typecheck until the entitlement is wired up.
 */
export type QuestionGateFeature = NonNullable<
  (typeof QUESTION_TYPE_SPECS)[QuestionType]["feature"]
>;

/**
 * The set of types the table says may be a GROUP child must equal the list the
 * SERVER validates against (`GROUP_CHILD_TYPES`). Drift either way is a compile
 * error: a type the editor offers but the API rejects, or vice versa.
 */
type AssertNever<T extends never> = T;
type RegistryGroupChildType = {
  [K in QuestionType]: (typeof QUESTION_TYPE_SPECS)[K]["canBeGroupChild"] extends true ? K : never;
}[QuestionType];
export type _GroupChildTypesAgree = [
  AssertNever<Exclude<RegistryGroupChildType, GroupChildType>>,
  AssertNever<Exclude<GroupChildType, RegistryGroupChildType>>,
];

/**
 * Per-question mirror of the save blockers. A collapsed card hides the inline
 * warning, so it needs to flag on its own header that this is the question
 * standing between Save and the teacher (D-258).
 */
export function questionBlocksSave(q: Question): boolean {
  return QUESTION_TYPE_SPECS[q.type].blocksSave(q);
}

/** A GROUP child draft is valid per its type (prompt + type-specific minimums). */
export function childValid(c: Question): boolean {
  if (c.prompt.trim() === "") return false;
  return QUESTION_TYPE_SPECS[c.type].childValid(c);
}

/**
 * Every field error for one question: the prompt rule that applies to all types,
 * plus that type's own rules. Keys are `q_<index>_<suffix>`, matching what the
 * field editors read out of `validationErrors`.
 */
export function validateQuestion(q: Question, qi: number, t: TFn): Record<string, string> {
  const errors: Record<string, string> = {};
  if (q.prompt.trim() === "") {
    errors[`q_${qi}_prompt`] = t("teach.quiz.validation.promptRequired");
  }
  for (const [suffix, message] of Object.entries(QUESTION_TYPE_SPECS[q.type].validate(q, t))) {
    errors[`q_${qi}_${suffix}`] = message;
  }
  return errors;
}

/** Serialize a GROUP child draft into its wire shape (options inline, no atSeconds). */
export function serializeChild(c: Question): WireChildPayload {
  const spec: QuestionTypeSpec = QUESTION_TYPE_SPECS[c.type];
  // A child only ever carries the payload of a type that may BE a child; the
  // guard keeps an unreachable CHART/GROUP child from serializing a chart or
  // recursing into a nested group.
  const asChild = spec.canBeGroupChild;
  return {
    /* v8 ignore next -- every GROUP child is constructed by emptyChild() or
       mapWireQuestion, both of which always assign a childId; this fallback
       guards a shape that can't occur via any authoring path. */
    id: c.childId ?? cid("child"),
    type: c.type,
    prompt: c.prompt,
    points: c.points,
    explanation: c.explanation || undefined,
    options:
      asChild && spec.usesOptions
        ? c.options.map((o) => ({
            text: o.text,
            isCorrect: o.isCorrect,
            mediaUrl: o.media?.url ?? null,
            mediaKind: o.media?.kind ?? null,
          }))
        : [],
    data: withAudioSettings(asChild ? spec.serializeData(c) : undefined, c),
  };
}

/** The top-level `data` payload for a question, audio settings folded in. */
export function serializeQuestionData(q: Question) {
  return withAudioSettings(QUESTION_TYPE_SPECS[q.type].serializeData(q), q);
}
