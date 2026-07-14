"use client";

import { Box, Checkbox, Radio, Stack, Typography, useTheme } from "@mui/material";
import { Fragment } from "react";
import ModernTextField from "@/components/ModernTextField";
import QuizFieldMedia from "@/components/quiz/QuizFieldMedia";
import MathAnswerField from "@/components/quiz/MathAnswerField";
import MathText from "@/components/BlockEditor/render/MathText";
import { answerMatches } from "@/lib/math-answer";
import { CheckCircleIcon, XIcon } from "@/components/icons";
import { radius } from "@/styles/brand.config";
import { groupAnswerKey, type LeafResult, type PublicGroupChild } from "@/lib/group-question";
import type { PublicClassificationData } from "@/lib/classification-question";
import ClassificationField from "./ClassificationField";
import MatchingField from "./MatchingField";

type Media = { url: string; kind: "IMAGE" | "VIDEO" };
type Tr = (key: string, values?: Record<string, string | number>) => string;

/**
 * GROUP question UI (D-175): a shared stimulus rendered once, then each child
 * sub-exercise rendered with its own type-appropriate field. Children address
 * their answers via the composite wire key "<groupId>::<childId>" so they sit in
 * the same flat answers map the rest of the runner uses.
 */
export default function GroupField({
  groupId,
  stimulus,
  childrenList,
  answers,
  disabled,
  setByKey,
  childResults,
  t,
}: {
  groupId: string;
  stimulus?: string;
  childrenList: PublicGroupChild[];
  answers: Record<string, string[]>;
  disabled: boolean;
  setByKey: (key: string, values: string[]) => void;
  childResults?: LeafResult[] | null;
  t: Tr;
}) {
  const letters = "abcdefghijklmnopqrstuvwxyz";

  return (
    <Stack spacing={2} sx={{ mt: 1 }}>
      {stimulus ? (
        <Box
          sx={{
            p: 1.75,
            borderRadius: "12px",
            bgcolor: "background.default",
            border: "1px solid",
            borderColor: "divider",
            fontSize: { xs: "0.9rem", sm: "1rem" },
            lineHeight: 1.7,
            "& p": { m: 0, mb: 0.5 },
          }}
          dangerouslySetInnerHTML={{ __html: stimulus }}
        />
      ) : null}

      {childrenList.map((child, ci) => {
        const key = groupAnswerKey(groupId, child.id);
        const selected = answers[key] ?? [];
        const cr = childResults?.find((r) => r.childId === child.id) ?? null;
        const setChild = (values: string[]) => setByKey(key, values);
        const setIndexed = (index: number, val: string) => {
          const next = [...selected];
          while (next.length <= index) next.push("");
          next[index] = val;
          setChild(next);
        };

        return (
          <Box
            key={child.id}
            sx={{
              pl: 1.5,
              borderLeft: "3px solid",
              borderColor: cr ? (cr.correct ? "success.main" : "error.main") : "divider",
            }}
          >
            <Stack
              direction="row"
              sx={{ alignItems: "baseline", gap: 0.75, mb: 0.5, flexWrap: "wrap" }}
            >
              <Typography component="span" sx={{ fontWeight: 700, color: "primary.main" }}>
                {letters[ci] ?? ci + 1})
              </Typography>
              <Typography component="div" sx={{ fontWeight: 600, flex: 1, minWidth: 0 }}>
                <MathText text={child.prompt} />
              </Typography>
              {cr ? (
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    color: cr.correct ? "success.main" : "error.main",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 0.25,
                  }}
                >
                  {cr.correct ? <CheckCircleIcon size={14} /> : <XIcon size={14} />}
                  {Math.round((cr.earned ?? 0) * 100) / 100}/{cr.points}
                </Typography>
              ) : null}
            </Stack>

            <ChildField
              child={child}
              selected={selected}
              disabled={disabled}
              cr={cr}
              t={t}
              onSelect={setChild}
              onIndexed={setIndexed}
            />
          </Box>
        );
      })}
    </Stack>
  );
}

function ChildField({
  child,
  selected,
  disabled,
  cr,
  t,
  onSelect,
  onIndexed,
}: {
  child: PublicGroupChild;
  selected: string[];
  disabled: boolean;
  cr: LeafResult | null;
  t: Tr;
  onSelect: (values: string[]) => void;
  onIndexed: (index: number, val: string) => void;
}) {
  const theme = useTheme();
  const p = child.payload;

  if (child.type === "CLASSIFICATION") {
    const c = p.classification as PublicClassificationData | undefined;
    if (!c) return null;
    return (
      <ClassificationField
        categories={c.categories}
        cards={c.cards}
        value={selected}
        disabled={disabled}
        onChange={onSelect}
        correctCards={cr?.correctClassification?.cards ?? null}
        t={t}
      />
    );
  }

  if (child.type === "MATCHING") {
    return (
      <MatchingField
        lefts={p.lefts ?? []}
        rights={p.rights ?? []}
        leftsMedia={(p.leftsMedia ?? []) as (Media | null)[]}
        rightsMedia={(p.rightsMedia ?? []) as (Media | null)[]}
        value={selected}
        disabled={disabled}
        onSet={(li, val) => onIndexed(li, val)}
        correctPairs={cr?.correctPairs}
      />
    );
  }

  if (child.type === "FILL_BLANK") {
    const n = p.blankCount ?? 0;
    return (
      <Stack spacing={1.25} sx={{ mt: 0.5 }}>
        {Array.from({ length: n }).map((_, bi) => {
          const val = selected[bi] ?? "";
          const accepted = cr?.correctBlanks?.[bi];
          // Same matcher as the server (math-aware, D-183).
          const state = accepted
            ? accepted.some((a) => answerMatches(a, val))
              ? "correct"
              : "wrong"
            : undefined;
          const isMath = !!p.mathBlanks?.[bi];
          return (
            <Stack key={bi} direction="row" sx={{ alignItems: "center", gap: 1 }}>
              <Typography variant="body2" sx={{ minWidth: 72, color: "text.secondary" }}>
                {t("courses.quiz.blankLabel", { number: bi + 1 })}
              </Typography>
              {isMath ? (
                <MathAnswerField
                  value={val}
                  onChange={(v) => onIndexed(bi, v)}
                  disabled={disabled || !!cr}
                  state={state}
                  ariaLabel={t("courses.quiz.blankLabel", { number: bi + 1 })}
                  minWidth={160}
                />
              ) : (
                <ModernTextField
                  value={val}
                  disabled={disabled || !!cr}
                  onChange={(e) => onIndexed(bi, e.target.value)}
                  placeholder={t("courses.quiz.fillPlaceholder")}
                  size="small"
                  error={state === "wrong"}
                  sx={
                    state === "correct"
                      ? { "& .MuiOutlinedInput-notchedOutline": { borderColor: "success.main" } }
                      : undefined
                  }
                />
              )}
              {accepted && state === "wrong" ? (
                <Typography variant="caption" component="div" sx={{ color: "success.main" }}>
                  {accepted.map((a, ai) => (
                    <Fragment key={ai}>
                      {ai > 0 ? " / " : null}
                      <MathText text={a} />
                    </Fragment>
                  ))}
                </Typography>
              ) : null}
            </Stack>
          );
        })}
      </Stack>
    );
  }

  // Choice types (SINGLE_CHOICE / MULTIPLE_CHOICE). Options carry index keys.
  const options = p.options ?? [];
  const multiple = child.type === "MULTIPLE_CHOICE";
  const toggle = (optKey: string) => {
    if (disabled || cr) return;
    if (multiple) {
      onSelect(
        selected.includes(optKey) ? selected.filter((k) => k !== optKey) : [...selected, optKey],
      );
    } else {
      onSelect([optKey]);
    }
  };
  return (
    <Stack spacing={1} sx={{ mt: 0.5 }}>
      {options.map((o) => {
        const checked = selected.includes(o.key);
        const pickState =
          cr && checked ? (cr.correctOptionKeys?.includes(o.key) ? "correct" : "wrong") : undefined;
        const pal = (theme.vars || theme).palette;
        const edge =
          pickState === "correct"
            ? pal.success.main
            : pickState === "wrong"
              ? pal.error.main
              : checked
                ? pal.primary.main
                : pal.divider;
        return (
          <Box
            key={o.key}
            component="label"
            onClick={() => toggle(o.key)}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              p: 1,
              border: "1.5px solid",
              borderColor: edge,
              borderRadius: `${radius.sm}px`,
              cursor: disabled || cr ? "default" : "pointer",
            }}
          >
            {multiple ? (
              <Checkbox checked={checked} disabled={disabled || !!cr} sx={{ p: 0 }} />
            ) : (
              <Radio checked={checked} disabled={disabled || !!cr} sx={{ p: 0 }} />
            )}
            <Box sx={{ flex: 1 }}>
              <MathText text={o.text} />
              {o.mediaUrl ? (
                <QuizFieldMedia
                  media={{ mediaUrl: o.mediaUrl, mediaKind: o.mediaKind as Media["kind"] }}
                  maxHeight={140}
                />
              ) : null}
            </Box>
            {pickState === "correct" ? (
              <CheckCircleIcon size={16} sx={{ color: "success.main" }} />
            ) : pickState === "wrong" ? (
              <XIcon size={16} sx={{ color: "error.main" }} />
            ) : null}
          </Box>
        );
      })}
    </Stack>
  );
}
