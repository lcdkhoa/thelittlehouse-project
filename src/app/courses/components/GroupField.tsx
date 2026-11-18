"use client";

import { useMemo } from "react";
import { Box, Stack, Typography } from "@mui/material";
import MathText from "@/components/BlockEditor/render/MathText";
import { CheckCircleIcon, XIcon } from "@/components/icons";
import { groupAnswerKey, type LeafResult, type PublicGroupChild } from "@/lib/group-question";
import type { PublicClassificationData } from "@/lib/classification-question";
import { resolveMatchStyle } from "@/lib/matching-question";
import { stimulusToText } from "@/lib/stimulus-text";
import ChoiceOptionCard from "./ChoiceOptionCard";
import ClassificationField from "./ClassificationField";
import {
  FillBlankAnswerKey,
  FillBlankPrompt,
  FillBlankStack,
  hasBlankMarkers,
  type FillBlankProps,
} from "./FillBlankField";
import MatchingField from "./MatchingField";
import OrderingField from "./OrderingField";

type Media = { url: string; kind: "IMAGE" | "VIDEO" };
type Tr = (key: string, values?: Record<string, string | number>) => string;

/**
 * GROUP question UI (D-175): a shared stimulus rendered once, then each child
 * sub-exercise rendered with its own type-appropriate field. Children address
 * their answers via the composite wire key "<groupId>::<childId>" so they sit in
 * the same flat answers map the rest of the runner uses.
 *
 * Every child type renders through the SAME component the top-level question uses
 * (`FillBlankField`, `MatchingField`, `ClassificationField`, `ChoiceOptionCard`) —
 * D-187. This file used to hand-roll fill-blank and choice, and its fill-blank copy
 * didn't understand the `<n>` prompt markers the editor and server both require, so
 * a child prompt rendered a literal "<1>" with its input stranded in a list below.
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
  const stimulusText = useMemo(() => stimulusToText(stimulus ?? ""), [stimulus]);

  return (
    <Stack spacing={2} sx={{ mt: 1 }}>
      {stimulus ? (
        <Box
          sx={{
            p: 1.75,
            borderRadius: "var(--lh-radius-sm)",
            bgcolor: "background.default",
            border: "1px solid",
            borderColor: "divider",
            fontSize: { xs: "0.9rem", sm: "1rem" },
            lineHeight: 1.7,
          }}
        >
          <MathText text={stimulusText} />
        </Box>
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
        // A fill-blank child's prompt carries the blanks inline (same as a
        // top-level FILL_BLANK) — its inputs sit IN the sentence, not below it.
        const inlineBlanks = child.type === "FILL_BLANK" && hasBlankMarkers(child.prompt);
        const fillBlankProps = {
          values: selected,
          mathBlanks: child.payload.mathBlanks,
          blankOptions: child.payload.blankOptions,
          disabled: disabled || !!cr,
          correctBlanks: cr?.correctBlanks,
          onSet: setIndexed,
          t,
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
              <Typography
                component="div"
                sx={{
                  fontWeight: 600,
                  flex: 1,
                  minWidth: 0,
                  ...(inlineBlanks ? { lineHeight: 2 } : {}),
                }}
              >
                {inlineBlanks ? (
                  <FillBlankPrompt prompt={child.prompt} {...fillBlankProps} />
                ) : (
                  <MathText text={child.prompt} />
                )}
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

            {inlineBlanks ? (
              // Blanks already sit in the sentence above; after grading, list the
              // accepted answers for the ones the learner got wrong.
              <FillBlankAnswerKey values={selected} correctBlanks={cr?.correctBlanks} />
            ) : (
              <ChildField
                child={child}
                selected={selected}
                disabled={disabled}
                cr={cr}
                t={t}
                fillBlankProps={fillBlankProps}
                onSelect={setChild}
                onIndexed={setIndexed}
              />
            )}
            {cr?.explanation ? (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.75, fontStyle: "italic" }}
              >
                <MathText text={cr.explanation} />
              </Typography>
            ) : null}
          </Box>
        );
      })}
    </Stack>
  );
}

/** One child's answer field, by type. Every branch delegates to the shared
 *  component the top-level question of that type uses. */
function ChildField({
  child,
  selected,
  disabled,
  cr,
  t,
  fillBlankProps,
  onSelect,
  onIndexed,
}: {
  child: PublicGroupChild;
  selected: string[];
  disabled: boolean;
  cr: LeafResult | null;
  t: Tr;
  fillBlankProps: FillBlankProps;
  onSelect: (values: string[]) => void;
  onIndexed: (index: number, val: string) => void;
}) {
  const p = child.payload;
  const locked = disabled || !!cr;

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

  if (child.type === "ORDERING") {
    const o = p.ordering;
    if (!o) return null;
    // The SAME component the top-level question renders — a private copy for children is
    // exactly the bug D-187 fixed.
    return (
      <OrderingField
        items={o.items}
        value={selected}
        disabled={disabled}
        onChange={onSelect}
        correctOrdering={cr?.correctOrdering ?? null}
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
        style={resolveMatchStyle(p.matchStyle)}
        selectLabel={t("courses.quiz.selectPlaceholder")}
        value={selected}
        disabled={disabled}
        onSet={(li, val) => onIndexed(li, val)}
        correctPairs={cr?.correctPairs}
      />
    );
  }

  if (child.type === "FILL_BLANK") {
    // Reached only for a prompt with no <n> markers — the parent renders the
    // blanks inline otherwise (and both validators require the markers).
    return (
      <>
        <FillBlankStack blankCount={p.blankCount ?? 0} labelMinWidth={72} {...fillBlankProps} />
        {cr ? <FillBlankAnswerKey values={selected} correctBlanks={cr.correctBlanks} /> : null}
      </>
    );
  }

  // Choice types (SINGLE_CHOICE / MULTIPLE_CHOICE). Options carry index keys.
  const options = p.options ?? [];
  const multiple = child.type === "MULTIPLE_CHOICE";
  const toggle = (optKey: string) => {
    if (locked) return;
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
        // Review reveal (D-216 parity with QuizQuestionItem): once graded, the
        // correct option(s) always show "correct" — even when the learner did
        // NOT pick them — so the answer key is visible; a picked wrong option
        // still shows "wrong".
        const isCorrectOption = !!cr?.correctOptionKeys?.includes(o.key);
        const pickState = cr
          ? isCorrectOption
            ? "correct"
            : checked
              ? "wrong"
              : undefined
          : undefined;
        return (
          <ChoiceOptionCard
            key={o.key}
            text={o.text}
            mediaUrl={o.mediaUrl}
            mediaKind={o.mediaKind}
            checked={checked}
            multiple={multiple}
            disabled={locked}
            state={pickState}
            onToggle={() => toggle(o.key)}
          />
        );
      })}
    </Stack>
  );
}
