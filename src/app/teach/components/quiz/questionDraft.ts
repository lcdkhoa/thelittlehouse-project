/**
 * The quiz-authoring draft model: the in-editor shape of a question, its
 * constructors, the wire↔draft mapping, and the serializers that turn a draft
 * back into the `data` payload the API stores.
 *
 * Extracted from `QuizEditor.tsx` (D-281) so the per-type behaviour table
 * (`questionTypeSpecs.ts`) can be built on top of it without importing a
 * 4.5k-line component. Pure data + functions — no React, no i18n.
 */

import type { ChartData } from "@/lib/chart-question";
import { resolveMatchStyle, type MatchStyle } from "@/lib/matching-question";
import { type OrderingData } from "@/lib/ordering-question";
import { resolveAudioMaxPlays } from "@/lib/quiz-audio-plays";
import {
  readQuestionTranscript,
  resolveReveal,
  type TranscriptReveal,
} from "@/lib/audio-transcript";
import { toQuestionType, type QuestionType } from "@/lib/validation";
import { emptyChartData, normalizeChartData } from "../ChartQuestionFields";

// One image/video/audio attachment (quiz_media, D-140; AUDIO added D-192). url =
// Cloudinary image, YouTube/Vimeo/direct video URL, or R2/direct audio URL; kind
// drives how the player renders it.
export type Media = { url: string; kind: "IMAGE" | "VIDEO" | "AUDIO" };
export type Option = { serverId?: string; text: string; isCorrect: boolean; media: Media | null };
// FILL_BLANK: one blank per entry; `accept` holds accepted answers joined by "|".
// Dictation (D-192) is just a FILL_BLANK whose prompt carries an AUDIO attachment —
// no separate question type; the shared QuizQuestionItem renders the prompt audio.
// `distractors` are the WRONG answers offered beside the correct one; any entry
// flips this blank to a dropdown for the learner (D-253). Empty ⇒ typed input.
export type Blank = { accept: string; distractors: string[] };
export type Pair = {
  left: string;
  right: string;
  leftMedia: Media | null;
  rightMedia: Media | null;
};

/** Translator handed to per-type validators so their messages stay i18n-driven. */
export type TFn = (key: string, params?: Record<string, string | number>) => string;

// CLASSIFICATION drafts (D-175): categories (bins) + cards, each card assigned a
// correct category. Text-only in the editor (media on cards is not authored here).
export type ClassCategory = { id: string; label: string };
export type ClassCard = { id: string; text: string; categoryId: string };
export type ClassificationDraft = {
  categories: ClassCategory[];
  cards: ClassCard[];
  partialCredit: boolean;
};
// GROUP draft (D-175): a shared stimulus + child sub-exercises. Each child is a
// Question draft (its own `group` stays empty — nesting is not allowed).
export type GroupDraft = { stimulus: string; children: Question[] };

export type Question = {
  serverId?: string;
  prompt: string;
  type: QuestionType;
  points: number;
  explanation: string;
  // In-video checkpoint timestamp (seconds). "" = end-of-lesson question.
  atSeconds: string;
  media: Media | null;
  options: Option[];
  blanks: Blank[];
  pairs: Pair[];
  // Per-gap credit for FILL_BLANK (D-253). Default off, so a stored question keeps
  // the score it had and there is no old-vs-new split in the editor.
  blankPartial: boolean;
  matchPartial: boolean;
  // MATCHING distractors: answers belonging to no pair, so there are more answers
  // than rows (APTIS Multiple Matching, D-249). Text only — no media.
  extraRights: string[];
  // How many times a learner may start playing this question's audio (D-250).
  // 0 = unlimited. Applies to EVERY type — a choice question with an audio prompt
  // is the main use case — so it lives outside the MATCHING-only fields.
  audioMaxPlays: number;
  // Transcript override + reveal policy for an audio prompt (D-251). Empty string =
  // no override, i.e. fall back to the audio FILE's own transcript. Free on every
  // plan, so there is no padlock on these two.
  audioTranscript: string;
  audioTranscriptReveal: TranscriptReveal;
  // How the learner answers a MATCHING question: dot-to-dot or one select per row.
  matchStyle: MatchStyle;
  // Interactive chart config incl. the answer key (CHART type, D-141).
  chart: ChartData;
  // CLASSIFICATION / GROUP config incl. answer keys (D-175).
  classification: ClassificationDraft;
  // ORDERING config (D-254). The array order IS the answer key; the raw textarea string
  // stays local to OrderingFields.
  ordering: OrderingData;
  group: GroupDraft;
  // Stable id when this Question is used as a GROUP child (wire/composite key).
  childId?: string;
};

// Deterministic client id generator (counter-based → stable across SSR/hydrate,
// and monotonic so newly-added ids never collide within a session). Loaded
// payloads are re-mapped through fresh ids, so cross-session stability isn't
// required — category/card/child ids only need internal consistency per payload.
let _cid = 0;
export const cid = (p = "c"): string => `${p}${_cid++}`;

export const emptyClassification = (): ClassificationDraft => {
  const c1 = cid("cat");
  const c2 = cid("cat");
  return {
    categories: [
      { id: c1, label: "" },
      { id: c2, label: "" },
    ],
    // Cards are authored per-category via the answers textarea (D-175 UX refresh).
    cards: [],
    partialCredit: true,
  };
};

// ORDERING starts empty: the teacher pastes the whole paragraph into one textarea, one
// sentence per line, so there is no "add a row" step to seed (D-254).
export const emptyOrdering = (): OrderingData => ({ items: [], partialCredit: true });

// Fields shared by every Question draft (excludes `type`/`group`/`childId`, which
// each constructor sets — keeps GROUP construction non-recursive).
export const baseQuestionFields = () => ({
  prompt: "",
  points: 1,
  explanation: "",
  atSeconds: "",
  media: null as Media | null,
  options: [
    { text: "", isCorrect: true, media: null },
    { text: "", isCorrect: false, media: null },
  ] as Option[],
  blanks: [{ accept: "", distractors: [] }] as Blank[],
  pairs: [
    { left: "", right: "", leftMedia: null, rightMedia: null },
    { left: "", right: "", leftMedia: null, rightMedia: null },
  ] as Pair[],
  blankPartial: false,
  matchPartial: true,
  extraRights: [] as string[],
  matchStyle: "connect" as MatchStyle,
  audioMaxPlays: 0,
  audioTranscript: "",
  audioTranscriptReveal: "after_submit" as TranscriptReveal,
  chart: emptyChartData(),
  classification: emptyClassification(),
  ordering: emptyOrdering(),
});

// A GROUP child: a Question draft with an empty (inert) group of its own.
export const emptyChild = (): Question => ({
  ...baseQuestionFields(),
  type: "SINGLE_CHOICE",
  group: { stimulus: "", children: [] },
  childId: cid("child"),
});
export const emptyGroup = (): GroupDraft => ({ stimulus: "", children: [emptyChild()] });

export const emptyQuestion = (): Question => ({
  ...baseQuestionFields(),
  type: "SINGLE_CHOICE",
  group: emptyGroup(),
});

/** Apply a question-type switch, preserving TRUE_FALSE / GROUP init side-effects. */
export function applyQuestionType(q: Question, newType: QuestionType): Question {
  let next: Question = { ...q, type: newType };
  if (newType === "TRUE_FALSE") {
    next = {
      ...next,
      options: [
        { text: "", isCorrect: true, media: null },
        { text: "", isCorrect: false, media: null },
      ],
    };
  } else if (q.type === "TRUE_FALSE") {
    next = {
      ...next,
      options: [
        { text: "", isCorrect: true, media: null },
        { text: "", isCorrect: false, media: null },
      ],
    };
  }
  if (newType === "GROUP" && next.group.children.length === 0) {
    next = { ...next, group: emptyGroup() };
  }
  return next;
}

export function createQuestionOfType(type: QuestionType): Question {
  return applyQuestionType(emptyQuestion(), type);
}

export function createChildOfType(type: QuestionType): Question {
  return applyQuestionType(emptyChild(), type);
}

/** Read a stored media pair (flat url+kind, or a nested object) into `Media | null`. */
export function toMedia(url?: string | null, kind?: string | null): Media | null {
  return url && (kind === "IMAGE" || kind === "VIDEO" || kind === "AUDIO") ? { url, kind } : null;
}

// Wire question shape as returned by GET /quiz (owner/authoring view) — also the
// shape of a GROUP child. `mapWireQuestion` handles both (children recurse).
export type WireQuestion = {
  id?: string;
  prompt: string;
  type: string;
  points: number;
  explanation?: string | null;
  atSeconds?: number | null;
  mediaUrl?: string | null;
  mediaKind?: string | null;
  options?: {
    id?: string;
    text: string;
    isCorrect: boolean;
    mediaUrl?: string | null;
    mediaKind?: string | null;
  }[];
  data?: {
    blanks?: { accept: string[]; distractors?: string[] }[];
    blankPartial?: boolean;
    pairs?: { left: string; right: string; leftMedia?: Media | null; rightMedia?: Media | null }[];
    matchPartial?: boolean;
    extraRights?: string[];
    matchStyle?: MatchStyle;
    audioMaxPlays?: number;
    audioTranscript?: string;
    audioTranscriptReveal?: TranscriptReveal;
    chart?: unknown;
    classification?: {
      categories: { id: string; label: string }[];
      cards: { id: string; text?: string; categoryId: string }[];
      partialCredit?: boolean;
    };
    ordering?: { items: string[]; partialCredit?: boolean };
    group?: { stimulus?: string; children: WireQuestion[] };
  } | null;
};

export type SavedQuestionIds = { id: string; optionIds: string[] };

/**
 * Map a wire question from GET /quiz into an editor draft, preserving server ids
 * on the question and its options. Imports (.docx/JSON/bank) must use `mapWireQuestion`
 * directly so they never inherit another question's database id.
 */
export function mapLoadedWireQuestion(q: WireQuestion): Question {
  const draft = mapWireQuestion(q);
  return {
    ...draft,
    ...(q.id ? { serverId: q.id } : {}),
    options: draft.options.map((o, oi) => {
      const oid = q.options?.[oi]?.id;
      return oid ? { ...o, serverId: oid } : o;
    }),
  };
}

/** Attach server-assigned question and option ids after a successful PUT save. */
export function adoptSavedIds(questions: Question[], saved: SavedQuestionIds[]): Question[] {
  return questions.map((q, qi) => {
    const row = saved[qi];
    if (!row) return q;
    return {
      ...q,
      serverId: row.id,
      options: q.options.map((o, oi) =>
        row.optionIds?.[oi] ? { ...o, serverId: row.optionIds[oi] } : o,
      ),
    };
  });
}

/** Map a wire question (or GROUP child) into an editor draft. */
export function mapWireQuestion(q: WireQuestion): Question {
  const base = baseQuestionFields();
  return {
    ...base,
    // The wire carries a bare string (API payload, .docx/JSON import, bank pick).
    // Narrowing here is what lets every downstream table be keyed by the union.
    type: toQuestionType(q.type),
    prompt: q.prompt,
    points: q.points,
    explanation: q.explanation ?? "",
    atSeconds: q.atSeconds != null ? String(q.atSeconds) : "",
    media: toMedia(q.mediaUrl, q.mediaKind),
    childId: q.id ?? cid("child"),
    options: q.options?.length
      ? q.options.map((o) => ({
          text: o.text,
          isCorrect: Boolean(o.isCorrect),
          media: toMedia(o.mediaUrl, o.mediaKind),
        }))
      : base.options,
    blanks: q.data?.blanks?.length
      ? q.data.blanks.map((b) => ({
          accept: b.accept.join("|"),
          distractors: b.distractors ?? [],
        }))
      : [{ accept: "", distractors: [] }],
    pairs:
      q.data?.pairs && q.data.pairs.length >= 2
        ? q.data.pairs.map((p) => ({
            left: p.left,
            right: p.right,
            leftMedia: p.leftMedia ?? null,
            rightMedia: p.rightMedia ?? null,
          }))
        : base.pairs,
    // Absent ⇒ all-or-nothing, so a stored question keeps its score (D-253).
    blankPartial: q.data?.blankPartial ?? false,
    matchPartial: q.data?.matchPartial ?? true,
    extraRights: q.data?.extraRights ?? [],
    matchStyle: resolveMatchStyle(q.data?.matchStyle),
    audioMaxPlays: resolveAudioMaxPlays(q.data),
    // Read through the shared resolvers so the editor agrees with the server on
    // what an absent key means (D-251): no override, and after_submit.
    audioTranscript: readQuestionTranscript(q.data) ?? "",
    audioTranscriptReveal: resolveReveal(q.data),
    chart: q.data?.chart ? normalizeChartData(q.data.chart) : emptyChartData(),
    classification: q.data?.classification
      ? {
          categories: q.data.classification.categories.map((c) => ({ id: c.id, label: c.label })),
          cards: q.data.classification.cards.map((c) => ({
            id: c.id,
            text: c.text ?? "",
            categoryId: c.categoryId,
          })),
          partialCredit: q.data.classification.partialCredit ?? true,
        }
      : emptyClassification(),
    ordering: q.data?.ordering
      ? {
          items: [...q.data.ordering.items],
          partialCredit: q.data.ordering.partialCredit ?? true,
        }
      : emptyOrdering(),
    group: q.data?.group
      ? {
          stimulus: q.data.group.stimulus ?? "",
          children: q.data.group.children.map(mapWireQuestion),
        }
      : { stimulus: "", children: [] },
  };
}

/**
 * Fold the audio settings — play budget (D-250) and transcript + reveal (D-251) —
 * into a question's `data` regardless of type: an audio prompt on a plain choice
 * question is the main use case, and choice types otherwise have no `data` at all.
 *
 * Each key is omitted at its default, so a question that configures none of them
 * stores exactly what it stored before these features existed. In particular an
 * omitted `audioTranscriptReveal` already MEANS after_submit server-side
 * (`resolveReveal`), so writing the default would just bloat every question.
 */
export function withAudioSettings<T extends object | undefined>(
  data: T,
  q: Pick<Question, "audioMaxPlays" | "audioTranscript" | "audioTranscriptReveal">,
) {
  const extra: Record<string, unknown> = {};
  if (q.audioMaxPlays > 0) extra.audioMaxPlays = q.audioMaxPlays;
  const transcript = q.audioTranscript.trim();
  if (transcript) extra.audioTranscript = transcript;
  if (q.audioTranscriptReveal === "always") extra.audioTranscriptReveal = "always";
  if (Object.keys(extra).length === 0) return data;
  return { ...(data ?? {}), ...extra };
}

/**
 * The MATCHING `data` payload, shared by the top-level question and a GROUP child
 * so the two can never drift (D-249). `extraRights` is omitted entirely when empty
 * so a question that uses no distractor stores exactly what it stored before.
 */
export function serializeMatching(q: Question) {
  const extraRights = serializeExtraRights(q.extraRights);
  return {
    pairs: serializePairs(q.pairs),
    matchPartial: q.matchPartial,
    matchStyle: q.matchStyle,
    ...(extraRights.length ? { extraRights } : {}),
  };
}

/** Trim + drop blank distractor rows the teacher left empty. */
export function serializeExtraRights(list: string[]) {
  return list.map((r) => r.trim()).filter((r) => r !== "");
}

export function serializeBlanks(blanks: Blank[]) {
  return blanks
    .map((b) => {
      const distractors = b.distractors.map((d) => d.trim()).filter(Boolean);
      return {
        accept: b.accept
          .split("|")
          .map((s) => s.trim())
          .filter(Boolean),
        // Omitted entirely when empty, so a typed blank stores exactly what it
        // stored before this feature existed (D-253).
        ...(distractors.length ? { distractors } : {}),
      };
    })
    .filter((b) => b.accept.length > 0);
}

/** The FILL_BLANK `data` payload, shared by the top-level question and a GROUP
 *  child so the two can never drift. `blankPartial` is omitted unless on. */
export function serializeFillBlank(q: Question) {
  return {
    blanks: serializeBlanks(q.blanks),
    ...(q.blankPartial ? { blankPartial: true } : {}),
  };
}

export function serializePairs(pairs: Pair[]) {
  return pairs
    .filter((p) => p.left.trim() && p.right.trim())
    .map((p) => ({
      left: p.left.trim(),
      right: p.right.trim(),
      leftMedia: p.leftMedia ?? null,
      rightMedia: p.rightMedia ?? null,
    }));
}

export function serializeClassification(c: ClassificationDraft) {
  return {
    categories: c.categories.map((x) => ({ id: x.id, label: x.label.trim() })),
    cards: c.cards.map((x) => ({ id: x.id, text: x.text.trim(), categoryId: x.categoryId })),
    partialCredit: c.partialCredit,
  };
}

export function serializeOrdering(o: OrderingData) {
  // Items are already trimmed by splitOrderingLines; trim again so a payload loaded from the
  // wire and saved untouched is normalised the same way.
  return { items: o.items.map((s) => s.trim()), partialCredit: o.partialCredit };
}

/**
 * A structural fingerprint of a question draft, for the editor's dirty check.
 *
 * Compares the WHOLE draft rather than a hand-written field list. Every such
 * list in this editor has eventually gone stale, and the failure mode is silent
 * and total: the Save button never lights up, so the teacher's edit cannot be
 * saved at all. It happened once when `distractors`/`blankPartial` were added
 * (D-253) and the per-type branches were the same trap waiting for question type
 * number ten (D-281). A fingerprint covers new fields and new types by
 * construction — there is nothing left to remember.
 *
 * `atSeconds` is the one field whose relevance depends on mode: outside a video
 * quiz it is never sent, so it must not register as a change.
 */
export function questionFingerprint(q: Question, videoMode: boolean): string {
  const { serverId: _qId, ...rest } = q;
  return JSON.stringify({
    ...rest,
    options: q.options.map(({ serverId: _oId, ...o }) => o),
    atSeconds: videoMode ? q.atSeconds : "",
  });
}

/** The `<n>` markers a fill-blank prompt carries, in the order they appear. */
export function blankMarkers(prompt: string): number[] {
  return [...prompt.matchAll(/<(\d+)>/g)].map((m) => Number(m[1]));
}

/**
 * A fill-blank question is valid when its prompt contains exactly the markers
 * <1>..<n> (n = number of blanks), each once — no duplicates, gaps, or mismatch.
 */
export function fillBlankValid(q: Question): boolean {
  /* v8 ignore next -- every call site (fillInvalid, childValid, FillBlankFields)
     already guards on `q.type === "FILL_BLANK"` before calling this, so the
     non-FILL_BLANK early-return never actually fires; kept as a defensive
     contract for any future caller. */
  if (q.type !== "FILL_BLANK") return true;
  const nums = blankMarkers(q.prompt);
  const n = q.blanks.length;
  if (nums.length !== n) return false;
  const sorted = [...nums].sort((a, b) => a - b);
  return sorted.every((v, i) => v === i + 1);
}

/** A CLASSIFICATION draft is valid: ≥2 labelled categories, ≥1 card, every card
 *  has text and points at an existing category. */
export function classificationValid(c: ClassificationDraft): boolean {
  return (
    c.categories.length >= 2 &&
    c.categories.every((x) => x.label.trim() !== "") &&
    c.cards.length >= 1 &&
    c.cards.every(
      (x) => x.text.trim() !== "" && c.categories.some((cat) => cat.id === x.categoryId),
    )
  );
}

/**
 * True when a Question draft holds any real, teacher-entered content, in any
 * of its type-specific slots — not just `prompt`/`options` (BUG-FIXED: those
 * were the only two `hasContent` used to check, so e.g. a MATCHING question
 * with real pairs but an empty prompt was reported as "empty"). Every draft
 * carries every field regardless of its current `type` (see
 * `baseQuestionFields`), so it's safe to check all of them unconditionally.
 * GROUP recurses into its children (each a Question draft in its own right).
 */
export function hasQuestionContent(q: Question): boolean {
  if (q.prompt.trim() !== "") return true;
  if (q.options.some((o) => o.text.trim() !== "")) return true;
  if (q.blanks.some((b) => b.accept.trim() !== "")) return true;
  if (q.pairs.some((p) => p.left.trim() !== "" || p.right.trim() !== "")) return true;
  if (
    q.classification.cards.length > 0 ||
    q.classification.categories.some((c) => c.label.trim() !== "")
  ) {
    return true;
  }
  if (
    (q.chart?.series ?? []).some((s) => (s.label ?? "").trim() !== "") ||
    (q.chart?.distractors ?? []).some((d) => d.trim() !== "") ||
    (q.chart?.title ?? "").trim() !== ""
  ) {
    return true;
  }
  // An ORDERING question's content lives entirely in its sentences, so a teacher who left
  // the prompt empty would otherwise be told the builder is empty — and the "Replace
  // questions?" confirm before a docx/JSON import would be skipped, wiping their work.
  if (q.ordering.items.length > 0) return true;
  if (q.group.stimulus.trim() !== "") return true;
  if (q.group.children.some((c) => hasQuestionContent(c))) return true;
  return false;
}
