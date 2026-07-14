"use client";

import { Box, Checkbox, Collapse, Fade, Paper, Radio, Stack, Typography } from "@mui/material";
import React from "react";
import ModernChip from "@/components/ModernChip";
import ModernTextField from "@/components/ModernTextField";
import NumberBadge from "@/components/NumberBadge";
import MathText from "@/components/BlockEditor/render/MathText";
import ChartInteractive, { type ChartPartState } from "@/components/quiz/ChartInteractive";
import PieBuilder from "@/components/quiz/ChartInteractive/PieBuilder";
import QuizFieldMedia from "@/components/quiz/QuizFieldMedia";
import MathAnswerField from "@/components/quiz/MathAnswerField";
import { CheckCircleIcon, XIcon } from "@/components/icons";
import { radius } from "@/styles/brand.config";
import { answerMatches, containsMath } from "@/lib/math-answer";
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
import MatchingField from "./MatchingField";
import ClassificationField from "./ClassificationField";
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
  lefts?: string[];
  rights?: string[];
  leftsMedia?: (Media | null)[];
  rightsMedia?: (Media | null)[];
  blanks?: { accept: string[] }[];
  pairs?: { left: string; right: string; leftMedia?: Media | null; rightMedia?: Media | null }[];
  // CHART (D-141): learners get the stripped public shape; owner preview gets
  // the full authoring payload (normalized by publicChart below).
  chart?: PublicChartData | ChartData;
  // CLASSIFICATION / GROUP (D-175): learners get the stripped public shape.
  classification?: PublicClassificationData;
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
}

export interface QResult {
  questionId: string;
  correct: boolean;
  earned?: number;
  points?: number;
  correctOptionIds: string[];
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
  // GROUP: per-child grading detail.
  group?: { children: LeafResult[] };
  explanation: string | null;
}

export interface SubmitResult {
  score: number;
  passed: boolean;
  passingScore: number;
  results: QResult[];
}

/** Trim a points value to at most 2 decimals (matching partial credit). */
export const fmtPoints = (n: number) => Math.round(n * 100) / 100;

/** Normalize the API `data` (learner-stripped or owner-preview shape) for rendering. */
export function normalizeData(data: QuestionData | null | undefined) {
  const blankCount = data?.blankCount ?? data?.blanks?.length ?? 0;
  // Learner shape carries the flags; owner preview derives them from the answer key.
  const mathBlanks =
    data?.mathBlanks ?? data?.blanks?.map((b) => b.accept.some(containsMath)) ?? [];
  const lefts = data?.lefts ?? data?.pairs?.map((p) => p.left) ?? [];
  const rights = data?.rights ?? data?.pairs?.map((p) => p.right) ?? [];
  // Parallel media arrays (learner shape carries them explicitly; owner-preview
  // shape derives them from the authoring pairs).
  const leftsMedia = data?.leftsMedia ?? data?.pairs?.map((p) => p.leftMedia ?? null) ?? [];
  const rightsMedia = data?.rightsMedia ?? data?.pairs?.map((p) => p.rightMedia ?? null) ?? [];
  return { blankCount, mathBlanks, lefts, rights, leftsMedia, rightsMedia };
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
      } else {
        done = sub.length > 0;
      }
      if (!done) return "courses.quiz.unansweredError";
    }
    return null;
  }
  return selected.length === 0 ? "courses.quiz.unansweredError" : null;
}

/** An inline fill-in blank: a small "(n)" marker + an underline text input that
 *  grows with its content. Colours green/red once results are in. A blank whose
 *  answer key is a formula gets a math input instead (`math`, D-183). */
function InlineBlank({
  n,
  value,
  disabled,
  state,
  math,
  onChange,
  t,
}: {
  n: number;
  value: string;
  disabled: boolean;
  state?: "correct" | "wrong";
  math: boolean;
  onChange: (v: string) => void;
  t: (key: string, values?: Record<string, string | number>) => string;
}) {
  const borderColor =
    state === "correct" ? "success.main" : state === "wrong" ? "error.main" : "primary.main";
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "baseline",
        gap: 0.25,
        mx: 0.5,
        whiteSpace: "nowrap",
      }}
    >
      <Box
        component="span"
        sx={{ fontSize: "0.62em", fontWeight: 700, color: "primary.main", lineHeight: 1 }}
      >
        ({n})
      </Box>
      {math ? (
        <MathAnswerField
          value={value}
          onChange={onChange}
          disabled={disabled}
          state={state}
          ariaLabel={t("courses.quiz.blankLabel", { number: n })}
        />
      ) : (
        <Box
          component="input"
          type="text"
          value={value}
          disabled={disabled}
          aria-label={`blank ${n}`}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          sx={{
            font: "inherit",
            fontWeight: 400,
            textAlign: "center",
            // Short underline by default; grows modestly with the typed answer.
            width: `${Math.min(20, Math.max(4, value.length + 1))}ch`,
            border: "none",
            borderBottom: "2px solid",
            borderColor,
            bgcolor: "transparent",
            outline: "none",
            color: "text.primary",
            WebkitTextFillColor: "currentColor",
            px: 0.5,
            // Lift the underline closer to the text baseline.
            transform: "translateY(-3px)",
            "&:focus": { borderColor: "primary.dark" },
          }}
        />
      )}
    </Box>
  );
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
}) {
  const { blankCount, mathBlanks, lefts, rights, leftsMedia, rightsMedia } = normalizeData(q.data);
  // Fill-in-the-blank: when the prompt contains <n> markers, render the sentence
  // inline with the blanks in place (e.g. "… <1> …" → "… ⁽¹⁾____ …").
  const hasInlineBlanks = q.type === "FILL_BLANK" && /<\d+>/.test(q.prompt);
  // Same matcher the server grades with — otherwise a blank the server marks
  // correct (e.g. `\dfrac{1}{2}` vs `\frac{1}{2}`) would still colour red.
  const blankState = (bi: number, val: string): "correct" | "wrong" | undefined => {
    const accepted = r?.correctBlanks?.[bi];
    if (!accepted) return undefined;
    return accepted.some((a) => answerMatches(a, val)) ? "correct" : "wrong";
  };
  const fillParts = () =>
    q.prompt.split(/(<\d+>)/g).map((part, idx) => {
      const m = part.match(/^<(\d+)>$/);
      if (!m) return <MathText key={idx} text={part} />;
      const n = Number(m[1]);
      const bi = n - 1;
      const val = selected[bi] ?? "";
      return (
        <InlineBlank
          key={idx}
          n={n}
          value={val}
          disabled={disabled}
          state={blankState(bi, val)}
          math={!!mathBlanks[bi]}
          onChange={(v) => setIndexed(q, bi, v)}
          t={t}
        />
      );
    });

  const body = (
    <>
      <Stack direction="row" sx={{ gap: 1.5, mb: 1, alignItems: "flex-start" }}>
        <NumberBadge n={qi + 1} sx={{ mt: 0.25 }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          {/* Editorial eyebrow: question type · points (earned/total after grading). */}
          <Typography
            component="p"
            sx={{
              fontSize: 11,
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
            {hasInlineBlanks ? fillParts() : <MathText text={q.prompt} />}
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
      {/* Prompt media (image/video), shown under the question text. */}
      <QuizFieldMedia media={{ mediaUrl: q.mediaUrl, mediaKind: q.mediaKind }} />
      {/* spacing only takes effect for MULTIPLE_CHOICE/SINGLE_CHOICE, whose
          option cards map in as this Stack's direct children; every other
          branch renders a single (already-spaced) child, so it's unaffected. */}
      <Stack spacing={1.25}>
        {q.type === "FILL_BLANK" ? (
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            {/* Fallback (no <n> markers): stacked, numbered inputs below. */}
            {!hasInlineBlanks
              ? Array.from({ length: blankCount }).map((_, bi) => (
                  <Stack key={bi} direction="row" sx={{ alignItems: "center", gap: 1 }}>
                    <Typography variant="body2" sx={{ minWidth: 88, color: "text.secondary" }}>
                      {t("courses.quiz.blankLabel", { number: bi + 1 })}
                    </Typography>
                    {mathBlanks[bi] ? (
                      <MathAnswerField
                        value={selected[bi] ?? ""}
                        onChange={(v) => setIndexed(q, bi, v)}
                        disabled={disabled}
                        state={blankState(bi, selected[bi] ?? "")}
                        ariaLabel={t("courses.quiz.blankLabel", { number: bi + 1 })}
                        minWidth={180}
                      />
                    ) : (
                      <ModernTextField
                        value={selected[bi] ?? ""}
                        disabled={disabled}
                        onChange={(e) => setIndexed(q, bi, e.target.value)}
                        placeholder={t("courses.quiz.fillPlaceholder")}
                        size="small"
                        fullWidth
                      />
                    )}
                  </Stack>
                ))
              : null}
          </Stack>
        ) : q.type === "MATCHING" ? (
          <Stack spacing={1.5} sx={{ mt: 1 }}>
            <MatchingField
              lefts={lefts}
              rights={rights}
              leftsMedia={leftsMedia}
              rightsMedia={rightsMedia}
              value={selected}
              disabled={disabled}
              onSet={(li, val) => setIndexed(q, li, val)}
              correctPairs={r?.correctPairs}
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
                    review={!!r}
                    tolerance={r?.correctChart?.tolerance ?? 2}
                    expected={r?.correctChart?.series ?? null}
                    disabled={disabled}
                    onChange={(next) => setWhole(q, next.map(encodeChartAnswerPart))}
                  />
                );
              }
              const parts = chartPartsFrom(pub, selected);
              return (
                <ChartInteractive
                  mode={r ? "review" : "answer"}
                  kind={pub.kind}
                  title={pub.title}
                  tasks={pub.tasks}
                  step={pub.step}
                  tolerance={r?.correctChart?.tolerance ?? 2}
                  xLabels={pub.xLabels}
                  axis={pub.axis}
                  parts={parts}
                  labelChips={pub.labelChips}
                  expected={r?.correctChart?.series ?? null}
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
              correctCards={r?.correctClassification?.cards ?? null}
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
              childResults={r?.group?.children ?? null}
              t={t}
            />
          ) : null
        ) : q.type === "TRUE_FALSE" ? (
          <Stack spacing={2} sx={{ mt: 1 }}>
            {q.options.map((o) => {
              const isAnswerKeyTrue = r?.correctOptionIds.includes(o.id);
              let currentValue = "";
              if (selected.includes(o.id)) {
                currentValue = "true";
              } else if (selected.includes(o.id + ":false")) {
                currentValue = "false";
              }

              const isSubCorrect = r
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
                    {r ? (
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
                      const pickState =
                        r && isSelected ? (isSubCorrect ? "correct" : "wrong") : undefined;
                      return (
                        <Box
                          key={val}
                          component="label"
                          sx={(theme) => {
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
                              borderRadius: `${radius.sm}px`,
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
            // After grading, mark the learner's OWN picks right/wrong — without
            // revealing the answer key (un-picked options stay neutral).
            const pickState =
              r && checked ? (r.correctOptionIds.includes(o.id) ? "correct" : "wrong") : undefined;
            // Clickable "card" option (Playful-Editorial §6): the whole card is
            // the click target (wrapped in <label>) so the native Radio/Checkbox
            // still drives keyboard + AT selection. Selected/graded state paints
            // the border + a soft tint; the reveal check self-draws.
            return (
              <Box
                key={o.id}
                component="label"
                sx={(theme) => {
                  const p = (theme.vars || theme).palette;
                  const edge =
                    pickState === "correct"
                      ? p.success.main
                      : pickState === "wrong"
                        ? p.error.main
                        : checked
                          ? p.primary.main
                          : p.divider;
                  const tint =
                    pickState === "correct"
                      ? `rgba(${p.success.mainChannel} / 0.08)`
                      : pickState === "wrong"
                        ? `rgba(${p.error.mainChannel} / 0.08)`
                        : checked
                          ? `rgba(${p.primary.mainChannel} / 0.06)`
                          : "transparent";
                  return {
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    p: 1.25,
                    border: "1.5px solid",
                    borderColor: edge,
                    borderRadius: `${radius.sm}px`,
                    bgcolor: tint,
                    cursor: disabled ? "default" : "pointer",
                    transition: "border-color 0.15s ease, background-color 0.15s ease",
                    "&:hover":
                      disabled || pickState || checked
                        ? undefined
                        : { bgcolor: "action.hover", borderColor: p.text.disabled },
                  };
                }}
              >
                {q.type === "MULTIPLE_CHOICE" ? (
                  <Checkbox
                    checked={checked}
                    disabled={disabled}
                    onChange={() => select(q, o.id)}
                    sx={{ p: 0 }}
                  />
                ) : (
                  <Radio
                    checked={checked}
                    disabled={disabled}
                    onChange={() => select(q, o.id)}
                    sx={{ p: 0 }}
                  />
                )}
                <Box
                  sx={{
                    flex: 1,
                    fontSize: { xs: "0.875rem", sm: "0.9375rem", md: "1rem" },
                    ...(pickState && {
                      fontWeight: 600,
                      color: pickState === "correct" ? "success.main" : "error.main",
                    }),
                  }}
                >
                  <MathText text={o.text} />
                  <QuizFieldMedia
                    media={{ mediaUrl: o.mediaUrl, mediaKind: o.mediaKind }}
                    maxHeight={160}
                  />
                </Box>
                {pickState === "correct" ? (
                  <CheckCircleIcon size={18} animate="draw" sx={{ color: "success.main" }} />
                ) : pickState === "wrong" ? (
                  <XIcon size={18} sx={{ color: "error.main" }} />
                ) : null}
              </Box>
            );
          })
        )}
      </Stack>
      <Collapse in={!!result} timeout={500}>
        {r?.explanation ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1, fontStyle: "italic" }}>
            <MathText text={r.explanation} />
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

export default QuizQuestionItem;
