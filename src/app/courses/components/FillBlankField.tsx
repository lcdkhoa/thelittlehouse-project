"use client";

import { Box, MenuItem, Select, Stack, Typography } from "@mui/material";
import React, { Fragment } from "react";
import ModernTextField from "@/components/ModernTextField";
import MathAnswerField from "@/components/quiz/MathAnswerField";
import MathText from "@/components/BlockEditor/render/MathText";
import { blankMatches } from "@/lib/quiz-grade-core";

/**
 * The one FILL_BLANK renderer (D-187), shared by the top-level question
 * (`QuizQuestionItem`) and the same type nested as a GROUP child (`GroupField`).
 *
 * A fill-blank prompt carries `<n>` markers — the editor *and* the server both
 * require exactly `<1>..<n>` (`validation.ts` → leafChildSchema / questionSchema).
 * `FillBlankPrompt` splits the sentence on those markers and drops an input in
 * place, so the learner reads "Có ⁽¹⁾____ học sinh…". GroupField used to render
 * the child prompt as plain text instead, which printed a literal "<1>" and left
 * the inputs stranded in a list below — the bug this module exists to prevent.
 *
 * `FillBlankStack` is the defensive fallback for a prompt with no markers
 * (legacy/backup-restored content the current validators would reject).
 */

type Tr = (key: string, values?: Record<string, string | number>) => string;

/** True when the prompt carries `<n>` blank markers → render the blanks inline. */
export function hasBlankMarkers(prompt: string): boolean {
  return /<\d+>/.test(prompt);
}

/** Answer key per blank, revealed by the grader (`correctBlanks[bi] = accepted[]`). */
export type CorrectBlanks = string[][] | null | undefined;

/**
 * Correct/wrong colouring for one blank — the same matcher the server grades with,
 * or a blank the server accepts (`\dfrac12` vs `\frac12`) would still paint red.
 */
export function blankState(
  correctBlanks: CorrectBlanks,
  bi: number,
  value: string,
): "correct" | "wrong" | undefined {
  const accepted = correctBlanks?.[bi];
  if (!accepted) return undefined;
  return blankMatches({ accept: accepted }, value) ? "correct" : "wrong";
}

/** The state every fill-blank field needs — spread into `FillBlankPrompt`/`FillBlankStack`. */
export interface FillBlankProps {
  /** Learner answers, indexed by blank (blank `<1>` = index 0). */
  values: string[];
  /** Per blank: does its answer key carry math? → a MathLive input (D-183). */
  mathBlanks?: boolean[];
  /**
   * Per blank: the options to pick from, already shuffled server-side. `null` /
   * absent ⇒ the learner types this blank (D-253). Index-aligned with `values`.
   */
  blankOptions?: (string[] | null)[];
  disabled: boolean;
  /** Answer key once graded (also locks the inputs). */
  correctBlanks?: CorrectBlanks;
  onSet: (index: number, value: string) => void;
  t: Tr;
}

/**
 * A blank the learner PICKS instead of types (D-253): the option list arrives
 * already shuffled from the server, so nothing here may reorder or extend it.
 * Shared by both layouts below — one dropdown implementation, like every other
 * per-type field in this module.
 */
function BlankSelect({
  options,
  value,
  disabled,
  state,
  ariaLabel,
  minWidth,
  onChange,
  t,
}: {
  options: string[];
  value: string;
  disabled: boolean;
  state?: "correct" | "wrong";
  ariaLabel: string;
  minWidth: number;
  onChange: (v: string) => void;
  t: Tr;
}) {
  return (
    <Select
      size="small"
      displayEmpty
      disabled={disabled}
      // A value the teacher has since removed would make MUI warn about an
      // out-of-range Select value — fall back to "unanswered" (the same guard
      // MatchingField's dropdown style uses).
      value={options.includes(value) ? value : ""}
      onChange={(e) => onChange(e.target.value)}
      inputProps={{ "aria-label": ariaLabel }}
      renderValue={(v) =>
        v ? (
          <MathText text={v as string} />
        ) : (
          <Box component="span" sx={{ color: "text.secondary" }}>
            {t("courses.quiz.blankSelect")}
          </Box>
        )
      }
      sx={{
        mx: 0.25,
        minWidth,
        font: "inherit",
        fontWeight: state ? 600 : 400,
        bgcolor: "background.paper",
        color:
          state === "correct" ? "success.main" : state === "wrong" ? "error.main" : "text.primary",
        "& .MuiSelect-select": { py: 0.25, pl: 1 },
        "& .MuiOutlinedInput-notchedOutline": {
          borderColor:
            state === "correct" ? "success.main" : state === "wrong" ? "error.main" : "divider",
        },
      }}
    >
      {options.map((opt, oi) => (
        <MenuItem key={oi} value={opt}>
          <MathText text={opt} />
        </MenuItem>
      ))}
    </Select>
  );
}

/** An inline fill-in blank: a small "(n)" marker + an underline input that grows
 *  with its content. Colours green/red once results are in. A blank whose answer
 *  key is a formula gets a math input instead (D-183); a blank carrying options
 *  becomes a dropdown, which wins over the math input (D-253). */
function InlineBlank({
  n,
  value,
  disabled,
  state,
  math,
  options,
  onChange,
  t,
}: {
  n: number;
  value: string;
  disabled: boolean;
  state?: "correct" | "wrong";
  math: boolean;
  options: string[] | null;
  onChange: (v: string) => void;
  t: Tr;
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
      {options ? (
        <BlankSelect
          options={options}
          value={value}
          disabled={disabled}
          state={state}
          ariaLabel={t("courses.quiz.blankLabel", { number: n })}
          minWidth={132}
          onChange={onChange}
          t={t}
        />
      ) : math ? (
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

/**
 * The prompt with its blanks rendered in place. Returns inline content — render it
 * inside the caller's own prompt `<Typography>` (the caller owns the type scale).
 */
export function FillBlankPrompt({
  prompt,
  values,
  mathBlanks,
  blankOptions,
  disabled,
  correctBlanks,
  onSet,
  t,
}: FillBlankProps & { prompt: string }) {
  return (
    <>
      {prompt.split(/(<\d+>)/g).map((part, idx) => {
        const m = part.match(/^<(\d+)>$/);
        if (!m) return <MathText key={idx} text={part} />;
        const n = Number(m[1]);
        const bi = n - 1;
        const value = values[bi] ?? "";
        return (
          <InlineBlank
            key={idx}
            n={n}
            value={value}
            disabled={disabled}
            state={blankState(correctBlanks, bi, value)}
            math={!!mathBlanks?.[bi]}
            options={blankOptions?.[bi] ?? null}
            onChange={(v) => onSet(bi, v)}
            t={t}
          />
        );
      })}
    </>
  );
}

/**
 * The accepted answers for every blank the learner got wrong, shown after grading.
 * Keyed by the same "(n)" marker the inline blanks carry.
 */
export function FillBlankAnswerKey({
  values,
  correctBlanks,
}: Pick<FillBlankProps, "values" | "correctBlanks">) {
  if (!correctBlanks?.length) return null;
  const wrong = correctBlanks
    .map((accepted, bi) => ({ accepted, bi }))
    .filter(
      ({ accepted, bi }) => accepted && blankState([accepted], 0, values[bi] ?? "") === "wrong",
    );
  if (!wrong.length) return null;
  return (
    <Stack spacing={0.25} sx={{ mt: 0.75 }}>
      {wrong.map(({ accepted, bi }) => (
        <Typography key={bi} variant="caption" component="div" sx={{ color: "success.main" }}>
          ({bi + 1}){" "}
          {accepted.map((a, ai) => (
            <Fragment key={ai}>
              {ai > 0 ? " / " : null}
              <MathText text={a} />
            </Fragment>
          ))}
        </Typography>
      ))}
    </Stack>
  );
}

/**
 * Fallback layout for a prompt with no `<n>` markers: stacked, numbered inputs
 * below the prompt.
 */
export function FillBlankStack({
  blankCount,
  values,
  mathBlanks,
  blankOptions,
  disabled,
  correctBlanks,
  onSet,
  t,
  labelMinWidth = 88,
}: FillBlankProps & { blankCount: number; labelMinWidth?: number }) {
  return (
    <Stack spacing={1.5} sx={{ mt: 1 }}>
      {Array.from({ length: blankCount }).map((_, bi) => {
        const value = values[bi] ?? "";
        const state = blankState(correctBlanks, bi, value);
        const label = t("courses.quiz.blankLabel", { number: bi + 1 });
        const options = blankOptions?.[bi] ?? null;
        return (
          <Stack key={bi} direction="row" sx={{ alignItems: "center", gap: 1 }}>
            <Typography variant="body2" sx={{ minWidth: labelMinWidth, color: "text.secondary" }}>
              {label}
            </Typography>
            {options ? (
              <BlankSelect
                options={options}
                value={value}
                disabled={disabled}
                state={state}
                ariaLabel={label}
                minWidth={180}
                onChange={(v) => onSet(bi, v)}
                t={t}
              />
            ) : mathBlanks?.[bi] ? (
              <MathAnswerField
                value={value}
                onChange={(v) => onSet(bi, v)}
                disabled={disabled}
                state={state}
                ariaLabel={label}
                minWidth={180}
              />
            ) : (
              <ModernTextField
                value={value}
                disabled={disabled}
                onChange={(e) => onSet(bi, e.target.value)}
                aria-label={t("courses.quiz.fillPlaceholder")}
                placeholder={t("courses.quiz.fillPlaceholder")}
                size="small"
                fullWidth
                error={state === "wrong"}
                sx={
                  state === "correct"
                    ? { "& .MuiOutlinedInput-notchedOutline": { borderColor: "success.main" } }
                    : undefined
                }
              />
            )}
          </Stack>
        );
      })}
    </Stack>
  );
}
