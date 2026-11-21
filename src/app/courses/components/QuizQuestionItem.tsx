"use client";

import { Box, Collapse, Fade, Paper, Radio, Stack, Typography } from "@mui/material";
import React from "react";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import NumberBadge from "@/components/NumberBadge";
import MathText from "@/components/BlockEditor/render/MathText";
import ChartInteractive, { type ChartPartState } from "@/components/quiz/ChartInteractive";
import PieBuilder from "@/components/quiz/ChartInteractive/PieBuilder";
import QuizFieldMedia from "@/components/quiz/QuizFieldMedia";
import { CheckCircleIcon, ChevronIcon, XIcon } from "@/components/icons";
import { containsMath } from "@/lib/math-answer";
import { assembleBlankOptions, blankIsDropdown } from "@/lib/fill-blank-question";
import { assembleRights, resolveMatchStyle } from "@/lib/matching-question";
import {
  encodeChartAnswerPart,
  parseChartAnswerPart,
  stripChart,
  type ChartData,
  type ChartKind,
  type PublicChartData,
} from "@/lib/chart-question";
import {
  parseClassificationAnswers,
  type PublicClassificationData,
} from "@/lib/classification-question";
import {
  groupAnswerKey,
  stripLeaf,
  type GroupChild,
  type LeafResult,
  type PublicGroupChild,
  type PublicGroupData,
} from "@/lib/group-question";
import { type OrderingData, type PublicOrderingData } from "@/lib/ordering-question";
import MatchingField from "./MatchingField";
import ClassificationField from "./ClassificationField";
import OrderingField from "./OrderingField";
import ChoiceOptionCard from "./ChoiceOptionCard";
import {
  FillBlankAnswerKey,
  FillBlankPrompt,
  FillBlankStack,
  hasBlankMarkers,
} from "./FillBlankField";
import GroupField from "./GroupField";

/**
 * The one renderer for a quiz question, shared by the full-page QuizRunner and the
 * in-video checkpoint dialog (VideoLessonPlayer). The video dialog used to carry a
 * second, choice-only renderer that silently dropped prompt/answer media, MathText
 * and every non-choice type — so a teacher could author an image-bearing FILL_BLANK
 * checkpoint that rendered as bare text with no inputs at all.
 */

// Media on a quiz prompt/answer/pair (quiz_media, D-140).
export type Media = { url: string; kind: "IMAGE" | "VIDEO" };

export interface Option {
  id: string;
  text: string;
  mediaUrl?: string | null;
  mediaKind?: string | null;
}

// Type-specific payload sent by the API. For learners the answer key is stripped
// (FILL_BLANK → blankCount; MATCHING → lefts + shuffled rights, with parallel
// *Media arrays). Owner preview may receive the authoring shape (blanks/pairs)
// instead — handled by normalize below.
export interface QuestionData {
  blankCount?: number;
  /** Per blank: is its answer a formula? → the learner gets a math input (D-183). */
  mathBlanks?: boolean[];
  /** Per blank: shuffled dropdown options; `null` = typed blank (D-253). */
  blankOptions?: (string[] | null)[];
  lefts?: string[];
  rights?: string[];
  leftsMedia?: (Media | null)[];
  rightsMedia?: (Media | null)[];
  blanks?: { accept: string[]; distractors?: string[] }[];
  pairs?: { left: string; right: string; leftMedia?: Media | null; rightMedia?: Media | null }[];
  /** MATCHING distractors + answer style (D-249). Owner preview gets the raw
   *  authoring fields; a learner gets `rights` already merged + `matchStyle`. */
  extraRights?: string[];
  matchStyle?: string;
  // CHART (D-141): learners get the stripped public shape; owner preview gets
  // the full authoring payload (normalized by publicChart below).
  chart?: PublicChartData | ChartData;
  // CLASSIFICATION / GROUP (D-175): learners get the stripped public shape.
  classification?: PublicClassificationData;
  /**
   * Learner shape carries the SHUFFLED texts; owner preview carries the authored order (the
   * quiz GET route returns early for an owner). Both shapes are structurally identical, which
   * is why one renderer serves both — `OrderingField` shuffles for display either way (D-254).
   */
  ordering?: PublicOrderingData | OrderingData;
  group?: PublicGroupData;
}

export interface Question {
  id: string;
  prompt: string;
  type: string;
  points: number;
  mediaUrl?: string | null;
  mediaKind?: string | null;
  options: Option[];
  data?: QuestionData | null;
  /** Server-counted audio play budget (D-250). Absent/0 ⇒ unlimited, plain player. */
  audioMaxPlays?: number;
  audioPlaysUsed?: number;
  /**
   * Transcript of the audio prompt (D-251). The SERVER decides whether we get the
   * text: `always` arrives here, `after_submit` arrives on the graded result
   * instead. `null` = audio exists but is not revealed yet; absent = no audio.
   * There is deliberately no client-side gate — a hidden-but-shipped transcript
   * would be readable in DevTools.
   */
  audioTranscript?: string | null;
}

export interface QResult {
  questionId: string;
  correct: boolean;
  earned?: number;
  points?: number;
  correctOptionIds: string[];
  /** Ephemeral grading hides the answer key — H5, D-464. */
  keyHidden?: boolean;
  correctBlanks?: string[][];
  correctPairs?: { left: string; right: string }[];
  correctChart?: {
    kind: ChartKind;
    series: { label: string; values: number[] }[];
    xLabels: string[] | null;
    tolerance: number;
  };
  // CLASSIFICATION answer key: each card's correct category.
  correctClassification?: {
    categories: { id: string; label: string }[];
    cards: { id: string; categoryId: string }[];
  };
  // ORDERING answer key: the texts in correct order (slot 1 first).
  correctOrdering?: string[];
  // GROUP: per-child grading detail.
  group?: { children: LeafResult[] };
  /** Transcript revealed with the grade (D-251) — the same channel as `explanation`. */
  audioTranscript?: string | null;
  explanation: string | null;
}

export interface SubmitResult {
  score: number;
  passed: boolean;
  passingScore: number;
  results: QResult[];
  /** Wall-clock seconds spent on the graded attempt, shown on the completed card (D-225). */
  durationSeconds?: number | null;
}

/** Trim a points value to at most 2 decimals (matching partial credit). */
export const fmtPoints = (n: number) => Math.round(n * 100) / 100;

/** Normalize the API `data` (learner-stripped or owner-preview shape) for rendering. */
export function normalizeData(data: QuestionData | null | undefined) {
  const blankCount = data?.blankCount ?? data?.blanks?.length ?? 0;
  // Learner shape carries the flags; owner preview derives them from the answer key.
  // A dropdown blank needs no math keyboard, so dropdown wins (D-253) — the same
  // rule the three serve strippers apply.
  const mathBlanks =
    data?.mathBlanks ??
    data?.blanks?.map((b) => !blankIsDropdown(b) && b.accept.some(containsMath)) ??
    [];
  // Learner shape carries the option list; owner preview receives the raw authoring
  // `blanks` and must derive it here — otherwise a teacher previewing their own
  // question sees typed inputs where a student sees dropdowns (the two-code-paths
  // trap of D-213).
  const blankOptions =
    data?.blankOptions ?? data?.blanks?.map((b) => assembleBlankOptions(b)) ?? [];
  const lefts = data?.lefts ?? data?.pairs?.map((p) => p.left) ?? [];
  const matchStyle = resolveMatchStyle(data?.matchStyle);
  // Learner shape: `rights`/`rightsMedia` already come merged (and de-duplicated
  // for dropdown) from the server. Owner-preview shape: only the raw `pairs` +
  // `extraRights` arrive, so build the column through the SAME `assembleRights`
  // the serve routes use — otherwise the teacher previewing their own question
  // sees a different answer column than the student (the two-code-paths trap of
  // D-213). Order is kept here: MatchingField shuffles once on mount, and
  // shuffling inside this render-time helper would reorder on every render.
  const authored = assembleRights(data?.pairs ?? [], data?.extraRights, {
    style: matchStyle,
    shuffleFn: (a) => a,
  });
  const rights = data?.rights ?? authored.rights;
  // Parallel media arrays (learner shape carries them explicitly; owner-preview
  // shape derives them from the authoring pairs — a distractor never has media).
  const leftsMedia = data?.leftsMedia ?? data?.pairs?.map((p) => p.leftMedia ?? null) ?? [];
  const rightsMedia = data?.rightsMedia ?? authored.rightsMedia;
  return {
    blankCount,
    mathBlanks,
    blankOptions,
    lefts,
    rights,
    leftsMedia,
    rightsMedia,
    matchStyle,
  };
}

/**
 * Normalize GROUP children for rendering.
 *
 * Learner path delivers `PublicGroupChild[]` (with `payload`); owner-preview
 * delivers raw `GroupChild[]` (with `data`/`options`, no `payload`).  Detect the
 * shape and convert when needed so the rest of the component always works with
 * the public shape.
 */
export function normalizeGroupChildren(
  children: (PublicGroupChild | GroupChild)[] | undefined,
): PublicGroupChild[] {
  if (!children) return [];
  return children.map((c) => {
    // Already in public shape?
    if ("payload" in c && c.payload !== undefined) return c as PublicGroupChild;
    // Raw authoring shape → convert via stripLeaf.
    const raw = c as GroupChild;
    return {
      id: raw.id,
      type: raw.type,
      prompt: raw.prompt,
      points: raw.points,
      payload: stripLeaf(raw),
    };
  });
}

/** CHART data → public shape (owner preview carries the full authoring payload). */
export function publicChart(data: QuestionData | null | undefined): PublicChartData | null {
  const c = data?.chart;
  if (!c) return null;
  if ("partCount" in c) return c;
  return c.series?.length ? stripChart(c) : null;
}

/** Starting parts for an untouched CHART question (mirrors `initial`). */
export function initialChartParts(pub: PublicChartData): ChartPartState[] {
  const nx = pub.kind === "AREA" ? Math.max(1, pub.xLabels?.length ?? 1) : 1;
  const n = pub.partCount;
  const startVal = (i: number): number => {
    if (pub.initial === "zero") return 0;
    if (pub.kind === "BAR") return 50;
    // Equal split summing to exactly 100 (last part absorbs rounding drift).
    const base = Math.floor(10000 / n) / 100;
    return i === n - 1 ? Math.round((100 - base * (n - 1)) * 100) / 100 : base;
  };
  return Array.from({ length: n }, (_, i) => ({
    label: pub.tasks.labels ? null : (pub.fixedLabels?.[i] ?? null),
    values: pub.fixedValues?.[i] ?? Array.from({ length: nx }, () => startVal(i)),
  }));
}

/** Current CHART parts from the wire answers (falls back to the initial state). */
export function chartPartsFrom(pub: PublicChartData, selected: string[]): ChartPartState[] {
  const init = initialChartParts(pub);
  if (!selected.length) return init;
  return init.map((p, i) => {
    const parsed = selected[i] != null ? parseChartAnswerPart(selected[i]) : null;
    return parsed
      ? { label: parsed.label ?? null, values: parsed.values?.length ? parsed.values : p.values }
      : p;
  });
}

/**
 * Completeness check for ONE question: the i18n key of the "you didn't finish this"
 * error, or null when it is fully answered. Shared so the quiz page's submit guard
 * and the video dialog's "Trả lời" button agree on what "answered" means for every
 * type — the dialog previously only understood a non-empty option array, which left
 * a FILL_BLANK checkpoint permanently un-submittable.
 */
export function unansweredKey(
  q: Question,
  answers: Record<string, string[]>,
): "courses.quiz.unansweredTrueFalseError" | "courses.quiz.unansweredError" | null {
  const selected = answers[q.id] ?? [];

  if (q.type === "TRUE_FALSE") {
    const allAnswered = q.options.every(
      (o) => selected.includes(o.id) || selected.includes(o.id + ":false"),
    );
    return allAnswered ? null : "courses.quiz.unansweredTrueFalseError";
  }
  if (q.type === "FILL_BLANK") {
    const { blankCount } = normalizeData(q.data);
    const filled = Array.from({ length: blankCount }).every(
      (_, i) => (selected[i] ?? "").trim() !== "",
    );
    return filled ? null : "courses.quiz.unansweredError";
  }
  if (q.type === "MATCHING") {
    const { lefts } = normalizeData(q.data);
    return lefts.every((_, i) => (selected[i] ?? "") !== "")
      ? null
      : "courses.quiz.unansweredError";
  }
  if (q.type === "CHART") {
    // Values always carry a state; only an unfinished labels task blocks.
    const pub = publicChart(q.data);
    if (pub?.tasks.labels && chartPartsFrom(pub, selected).some((p) => !p.label)) {
      return "courses.quiz.unansweredError";
    }
    return null;
  }
  if (q.type === "CLASSIFICATION") {
    const total = q.data?.classification?.cards.length ?? 0;
    return parseClassificationAnswers(selected).size < total
      ? "courses.quiz.unansweredError"
      : null;
  }
  if (q.type === "ORDERING") {
    const items = q.data?.ordering?.items ?? [];
    // Membership matters, not just non-emptiness: `OrderingField` renders a slot holding a
    // text that is no longer one of `items` as EMPTY (a stale localStorage answer after the
    // teacher edited the sentences), so accepting it here would enable Submit while the
    // learner sees a blank slot.
    return items.every((_, i) => items.includes(selected[i] ?? ""))
      ? null
      : "courses.quiz.unansweredError";
  }
  if (q.type === "GROUP") {
    for (const child of normalizeGroupChildren(q.data?.group?.children)) {
      const sub = answers[groupAnswerKey(q.id, child.id)] ?? [];
      let done: boolean;
      if (child.type === "FILL_BLANK") {
        const n = child.payload.blankCount ?? 0;
        done = Array.from({ length: n }).every((_, i) => (sub[i] ?? "").trim() !== "");
      } else if (child.type === "MATCHING") {
        done = (child.payload.lefts ?? []).every((_, i) => (sub[i] ?? "") !== "");
      } else if (child.type === "CLASSIFICATION") {
        const total = child.payload.classification?.cards.length ?? 0;
        done = parseClassificationAnswers(sub).size >= total;
      } else if (child.type === "ORDERING") {
        const items = child.payload.ordering?.items ?? [];
        // Membership, not just non-emptiness — see the top-level ORDERING branch above.
        done = items.every((_, i) => items.includes(sub[i] ?? ""));
      } else {
        done = sub.length > 0;
      }
      if (!done) return "courses.quiz.unansweredError";
    }
    return null;
  }
  return selected.length === 0 ? "courses.quiz.unansweredError" : null;
}

const QuizQuestionItem = React.memo(function QuizQuestionItem({
  q,
  qi,
  selected,
  r,
  disabled,
  select,
  setIndexed,
  setWhole,
  setByKey,
  answers,
  t,
  result,
  container = "paper",
  lessonId,
  attemptId = null,
  shareToken = null,
}: {
  q: Question;
  qi: number;
  selected: string[];
  r: QResult | undefined;
  disabled: boolean;
  select: (q: Question, optionId: string, trueFalseVal?: "true" | "false" | "") => void;
  setIndexed: (q: Question, index: number, value: string) => void;
  setWhole: (q: Question, values: string[]) => void;
  setByKey: (key: string, values: string[]) => void;
  answers: Record<string, string[]>;
  t: (key: string, values?: Record<string, string | number>) => string;
  result: SubmitResult | null;
  /** "plain" drops the outlined card chrome — the in-video dialog supplies its own. */
  container?: "paper" | "plain";
  /** Needed only to claim server-counted audio plays (D-250); omit ⇒ plain audio. */
  lessonId?: string;
  attemptId?: string | null;
  shareToken?: string | null;
}) {
  const {
    blankCount,
    mathBlanks,
    blankOptions,
    lefts,
    rights,
    leftsMedia,
    rightsMedia,
    matchStyle,
  } = normalizeData(q.data);
  const keyR: QResult | undefined = r?.keyHidden ? undefined : r;
  // Fill-in-the-blank: when the prompt contains <n> markers, render the sentence
  // inline with the blanks in place (e.g. "… <1> …" → "… ⁽¹⁾____ …").
  const hasInlineBlanks = q.type === "FILL_BLANK" && hasBlankMarkers(q.prompt);
  const fillBlankProps = {
    values: selected,
    mathBlanks,
    blankOptions,
    disabled,
    correctBlanks: keyR?.correctBlanks,
    onSet: (bi: number, v: string) => setIndexed(q, bi, v),
    t,
  };

  const body = (
    <>
      <Stack direction="row" sx={{ gap: 1.5, mb: 1, alignItems: "flex-start" }}>
        <NumberBadge n={qi + 1} sx={{ mt: 0.25 }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {/* Editorial eyebrow: question type · points (earned/total after grading). */}
          <Typography
            component="p"
            sx={{
              fontSize: "var(--lh-text-2xs)",
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "primary.main",
              mb: 0.5,
            }}
          >
            {t(`teach.quiz.types.${q.type}`)} ·{" "}
            {r ? `${fmtPoints(r.earned ?? 0)}/${r.points ?? q.points}` : q.points}{" "}
            {t("courses.quiz.points")}
          </Typography>
          <Typography
            component="div"
            variant="body1"
            sx={{
              fontWeight: 600,
              fontSize: { xs: "0.9375rem", sm: "1rem", md: "1.0625rem" },
              ...(hasInlineBlanks ? { lineHeight: 2 } : {}),
            }}
          >
            {hasInlineBlanks ? (
              <FillBlankPrompt prompt={q.prompt} {...fillBlankProps} />
            ) : (
              <MathText text={q.prompt} />
            )}
          </Typography>
        </Box>
        {r ? (
          <Fade in={!!result} timeout={500}>
            <Box sx={{ flexShrink: 0, display: "inline-flex" }}>
              <ModernChip
                tone={r.correct ? "success" : "error"}
                icon={r.correct ? <CheckCircleIcon size={15} /> : <XIcon size={15} />}
                label={r.correct ? t("courses.quiz.correct") : t("courses.quiz.incorrect")}
              />
            </Box>
          </Fade>
        ) : null}
      </Stack>
      {/* Prompt media (image/video/audio), shown under the question text. An audio
          prompt with a server-granted play budget renders the limited, seek-less
          player instead of <audio controls> (D-250). */}
      <QuizFieldMedia
        media={{ mediaUrl: q.mediaUrl, mediaKind: q.mediaKind }}
        audioBudget={
          lessonId && q.mediaKind === "AUDIO" && (q.audioMaxPlays ?? 0) > 0
            ? {
                lessonId,
                questionId: q.id,
                maxPlays: q.audioMaxPlays!,
                playsUsed: q.audioPlaysUsed ?? 0,
                attemptId,
                shareToken,
                t,
              }
            : undefined
        }
      />
      {/* Transcript of the audio prompt (D-251). Rendered HERE because this
          component is the single renderer for every question type on both the
          full-page runner and the in-video checkpoint (D-183/D-187) — a second
          transcript renderer is exactly the bug those decisions fixed. There is no
          gate in this component: the server either sent the text or it didn't.
          After grading, `r.audioTranscript` supersedes the served value (that is
          how an `after_submit` transcript arrives at all). */}
      {q.mediaKind === "AUDIO" ? (
        <AudioTranscriptBlock text={r?.audioTranscript ?? q.audioTranscript ?? null} t={t} />
      ) : null}
      {/* spacing only takes effect for MULTIPLE_CHOICE/SINGLE_CHOICE, whose
          option cards map in as this Stack's direct children; every other
          branch renders a single (already-spaced) child, so it's unaffected. */}
      <Stack spacing={1.25}>
        {q.type === "FILL_BLANK" ? (
          <>
            {/* Fallback (no <n> markers): stacked, numbered inputs below the prompt. */}
            {!hasInlineBlanks ? (
              <FillBlankStack blankCount={blankCount} {...fillBlankProps} />
            ) : null}
            {/* Review: reveal the accepted answers for the blanks the learner missed
                — the same key a fill-blank shows when nested in a GROUP (D-187 parity). */}
            {keyR ? (
              <FillBlankAnswerKey values={selected} correctBlanks={keyR.correctBlanks} />
            ) : null}
          </>
        ) : q.type === "MATCHING" ? (
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            <MatchingField
              lefts={lefts}
              rights={rights}
              leftsMedia={leftsMedia}
              rightsMedia={rightsMedia}
              style={matchStyle}
              selectLabel={t("courses.quiz.selectPlaceholder")}
              value={selected}
              disabled={disabled}
              onSet={(li, val) => setIndexed(q, li, val)}
              correctPairs={keyR?.correctPairs}
            />
          </Stack>
        ) : q.type === "CHART" ? (
          <Box sx={{ mt: 1 }}>
            {(() => {
              const pub = publicChart(q.data);
              if (!pub) return null;
              // Mockup "pie builder": PIE + both tasks → slider/dropdown layout with a
              // student-chosen slice count and no forced total. Every other config
              // keeps the shared ChartInteractive widget.
              if (pub.kind === "PIE" && pub.tasks.values && pub.tasks.labels) {
                const chips = pub.labelChips ?? [];
                const parts: ChartPartState[] = selected.length
                  ? selected.map((s) => {
                      const p = parseChartAnswerPart(s);
                      return {
                        label: p?.label ?? null,
                        values: p?.values?.length ? p.values : [0],
                      };
                    })
                  : initialChartParts(pub);
                return (
                  <PieBuilder
                    parts={parts}
                    title={pub.title}
                    labelChips={chips}
                    step={pub.step}
                    minParts={2}
                    maxParts={Math.max(2, Math.min(12, Math.max(pub.partCount, chips.length)))}
                    review={!!keyR}
                    tolerance={keyR?.correctChart?.tolerance ?? 2}
                    expected={keyR?.correctChart?.series ?? null}
                    disabled={disabled}
                    onChange={(next) => setWhole(q, next.map(encodeChartAnswerPart))}
                  />
                );
              }
              const parts = chartPartsFrom(pub, selected);
              return (
                <ChartInteractive
                  mode={keyR ? "review" : "answer"}
                  kind={pub.kind}
                  title={pub.title}
                  tasks={pub.tasks}
                  step={pub.step}
                  tolerance={keyR?.correctChart?.tolerance ?? 2}
                  xLabels={pub.xLabels}
                  axis={pub.axis}
                  parts={parts}
                  labelChips={pub.labelChips}
                  expected={keyR?.correctChart?.series ?? null}
                  disabled={disabled}
                  onChange={(next) => setWhole(q, next.map(encodeChartAnswerPart))}
                />
              );
            })()}
          </Box>
        ) : q.type === "CLASSIFICATION" ? (
          q.data?.classification ? (
            <ClassificationField
              categories={q.data.classification.categories}
              cards={q.data.classification.cards}
              value={selected}
              disabled={disabled}
              onChange={(vals) => setWhole(q, vals)}
              correctCards={keyR?.correctClassification?.cards ?? null}
              t={t}
            />
          ) : null
        ) : q.type === "ORDERING" ? (
          q.data?.ordering ? (
            <OrderingField
              items={q.data.ordering.items}
              value={selected}
              disabled={disabled}
              onChange={(vals) => setWhole(q, vals)}
              correctOrdering={keyR?.correctOrdering ?? null}
              t={t}
            />
          ) : null
        ) : q.type === "GROUP" ? (
          q.data?.group ? (
            <GroupField
              groupId={q.id}
              stimulus={q.data.group.stimulus}
              childrenList={normalizeGroupChildren(q.data.group.children)}
              answers={answers}
              disabled={disabled}
              setByKey={setByKey}
              childResults={keyR?.group?.children ?? null}
              t={t}
            />
          ) : null
        ) : q.type === "TRUE_FALSE" ? (
          <Stack spacing={2} sx={{ mt: 1 }}>
            {q.options.map((o) => {
              const isAnswerKeyTrue = keyR?.correctOptionIds.includes(o.id);
              let currentValue = "";
              if (selected.includes(o.id)) {
                currentValue = "true";
              } else if (selected.includes(o.id + ":false")) {
                currentValue = "false";
              }

              const isSubCorrect = keyR
                ? (currentValue === "true" && isAnswerKeyTrue) ||
                  (currentValue === "false" && !isAnswerKeyTrue)
                : null;

              return (
                <Stack
                  key={o.id}
                  direction={{ xs: "column", sm: "row" }}
                  sx={{
                    justifyContent: "space-between",
                    alignItems: { xs: "stretch", sm: "center" },
                    gap: { xs: 1, sm: 2 },
                    py: 1,
                    borderBottom: "1px dashed",
                    borderColor: "divider",
                  }}
                >
                  <Box sx={{ flex: 1 }}>
                    <Typography
                      variant="body2"
                      sx={{ fontSize: { xs: "0.875rem", sm: "0.9375rem", md: "1rem" } }}
                    >
                      <MathText text={o.text} />
                    </Typography>
                    <QuizFieldMedia
                      media={{ mediaUrl: o.mediaUrl, mediaKind: o.mediaKind }}
                      maxHeight={160}
                    />
                    {keyR ? (
                      <Fade in={!!result} timeout={500}>
                        <Typography
                          variant="caption"
                          sx={{
                            fontWeight: 600,
                            color: isSubCorrect ? "success.main" : "error.main",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 0.25,
                            mt: 0.5,
                          }}
                        >
                          {isSubCorrect ? <CheckCircleIcon size={15} /> : <XIcon size={15} />}
                          {isSubCorrect ? t("courses.quiz.accurate") : t("courses.quiz.inaccurate")}
                        </Typography>
                      </Fade>
                    ) : null}
                  </Box>
                  <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
                    {(["true", "false"] as const).map((val) => {
                      const isSelected = currentValue === val;
                      // Review reveal: the correct truth value always shows
                      // "correct" (even if the learner didn't pick it); a picked
                      // wrong value still shows "wrong" (D-213 follow-up).
                      const correctVal = isAnswerKeyTrue ? "true" : "false";
                      const pickState = keyR
                        ? val === correctVal
                          ? "correct"
                          : isSelected
                            ? "wrong"
                            : undefined
                        : undefined;
                      return (
                        <Box
                          key={val}
                          component="label"
                          // Observable reveal hook for tests: the CheckCircle/XIcon
                          // pair used elsewhere has no accessible name, and this
                          // row only paints border/text colour (no icon) — assert
                          // against this attribute rather than computed styles.
                          data-review-state={pickState ?? undefined}
                          sx={(theme) => {
                            // The app only ever renders a single `cssVariables:
                            // true` MUI theme (D-157, light-only), so
                            // `theme.vars` is always present; the bare-`theme`
                            // fallback is unreachable in this app.
                            /* v8 ignore next -- theme.vars is always set (cssVariables theme, D-157) */
                            const p = (theme.vars || theme).palette;
                            const edge =
                              pickState === "correct"
                                ? p.success.main
                                : pickState === "wrong"
                                  ? p.error.main
                                  : isSelected
                                    ? p.primary.main
                                    : p.divider;
                            const tint =
                              pickState === "correct"
                                ? `rgba(${p.success.mainChannel} / 0.08)`
                                : pickState === "wrong"
                                  ? `rgba(${p.error.mainChannel} / 0.08)`
                                  : isSelected
                                    ? `rgba(${p.primary.mainChannel} / 0.06)`
                                    : "transparent";
                            return {
                              display: "flex",
                              alignItems: "center",
                              gap: 0.5,
                              px: 1.25,
                              py: 0.75,
                              minWidth: 84,
                              justifyContent: "center",
                              border: "1.5px solid",
                              borderColor: edge,
                              borderRadius: "var(--lh-radius-sm)",
                              bgcolor: tint,
                              cursor: disabled ? "default" : "pointer",
                              transition: "border-color 0.15s ease, background-color 0.15s ease",
                              "&:hover":
                                disabled || pickState || isSelected
                                  ? undefined
                                  : { bgcolor: "action.hover", borderColor: p.text.disabled },
                            };
                          }}
                        >
                          <Radio
                            checked={isSelected}
                            disabled={disabled}
                            onChange={() => select(q, o.id, val)}
                            name={`tf-${o.id}`}
                            sx={{ p: 0 }}
                          />
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: 600,
                              ...(pickState && {
                                color: pickState === "correct" ? "success.main" : "error.main",
                              }),
                            }}
                          >
                            {val === "true" ? t("courses.quiz.true") : t("courses.quiz.false")}
                          </Typography>
                        </Box>
                      );
                    })}
                  </Stack>
                </Stack>
              );
            })}
          </Stack>
        ) : (
          q.options.map((o) => {
            const checked = selected.includes(o.id);
            // Review reveal (owner directive, D-213 follow-up): once graded, the
            // correct option(s) always show "correct" — even when the learner did
            // NOT pick them — so the answer key is visible; a picked wrong option
            // still shows "wrong". This reverses the old "un-picked stays neutral"
            // design (no answer-key reveal), which is the bug this fixes.
            const isCorrectOption = !!keyR?.correctOptionIds.includes(o.id);
            const pickState = keyR
              ? isCorrectOption
                ? "correct"
                : checked
                  ? "wrong"
                  : undefined
              : undefined;
            return (
              <ChoiceOptionCard
                key={o.id}
                text={o.text}
                mediaUrl={o.mediaUrl}
                mediaKind={o.mediaKind}
                checked={checked}
                multiple={q.type === "MULTIPLE_CHOICE"}
                disabled={disabled}
                state={pickState}
                onToggle={() => select(q, o.id)}
              />
            );
          })
        )}
      </Stack>
      <Collapse in={!!result} timeout={500}>
        {keyR?.explanation ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1, fontStyle: "italic" }}>
            <MathText text={keyR.explanation} />
          </Typography>
        ) : null}
      </Collapse>
    </>
  );

  if (container === "plain") return <Box>{body}</Box>;
  return (
    <Paper variant="outlined" sx={{ p: 2, borderRadius: "14px" }}>
      {body}
    </Paper>
  );
});

/**
 * The audio prompt's transcript, collapsed by default so a long listening script
 * never pushes the question itself off-screen (D-251).
 *
 * Purely presentational: it renders whatever text the server chose to send and
 * nothing when there is none. The reveal decision lives server-side
 * (`canSeeTranscript`) precisely so this component cannot leak it.
 *
 * `whiteSpace: "pre-wrap"` is load-bearing — a transcript's line breaks separate
 * speakers. Plain text, not MathText: D-186 covers answer fields, and a listening
 * script carries no LaTeX.
 */
function AudioTranscriptBlock({
  text,
  t,
}: {
  text: string | null;
  t: (key: string, values?: Record<string, string | number>) => string;
}) {
  const [open, setOpen] = React.useState(false);
  if (!text) return null;
  return (
    <Box sx={{ m: 2 }}>
      {/* Bordered pill + rotating chevron, NOT bare coloured text: as a plain label
          it sat between the audio player and the answer rows and read as a caption
          for them, so learners never tried clicking it. The resting border is what
          makes it legible as a control. */}
      <ModernButton
        buttonVariant="ghost"
        size="small"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        endIcon={
          <ChevronIcon
            size={15}
            sx={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .18s" }}
          />
        }
        sx={{
          border: "1px solid",
          borderColor: "divider",
          borderRadius: "999px",
          px: 1.5,
          py: 0.25,
          fontSize: "var(--lh-text-sm)",
          color: "primary.main",
        }}
      >
        {t("courses.quiz.transcript")}
      </ModernButton>
      <Collapse in={open}>
        <Box
          sx={{
            mt: 0.75,
            p: 1.5,
            borderRadius: "var(--lh-radius-sm)",
            bgcolor: "action.hover",
            whiteSpace: "pre-wrap",
            fontSize: "var(--lh-text-md)",
            lineHeight: 1.7,
          }}
        >
          {text}
        </Box>
      </Collapse>
    </Box>
  );
}

export default QuizQuestionItem;
