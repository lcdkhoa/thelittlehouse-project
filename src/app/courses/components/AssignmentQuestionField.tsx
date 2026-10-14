"use client";

import { Box, Collapse, Paper, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { LightbulbIcon, UserCircleIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import {
  answerCharCount,
  answerWordCount,
  isChoiceAnswer,
  MAX_CHOICE_OTHER_CHARS,
  MAX_CHOICE_TEXT_CHARS,
  splitPrompt,
  type ChoiceAnswer,
  type PublicAssignmentQuestion,
} from "@/lib/assignment-questions";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import ChoiceOptionCard from "./ChoiceOptionCard";
import SubmissionEditor from "./SubmissionEditor";

/**
 * One question inside a multi-question assignment (D-256, CHOICE since D-420).
 * SHORT stores a plain string, LONG a ProseMirror doc, CHOICE a `ChoiceAnswer`
 * (`{ selected, other?, text? }`).
 *
 * The counters are DISPLAY ONLY: going over a limit turns them amber but the
 * student can keep typing and can still submit — the teacher takes marks off
 * when grading. Hard-blocking would eat text mid-paste for no real gain.
 */
export default function AssignmentQuestionField({
  question,
  index,
  value,
  onChange,
  disabled,
}: {
  question: PublicAssignmentQuestion;
  index: number;
  value: unknown;
  onChange: (v: unknown) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [hintOpen, setHintOpen] = useState(false);
  const { title, rest } = splitPrompt(question.prompt);
  const headingId = `assignment-q${index}-title`;
  // Not `assignment-q${index}-hint`: that id is the teacher's hint field on the edit screen.
  const hintId = `assignment-q${index}-hint-body`;
  const isChoice = question.inputKind === "CHOICE";
  // Limits count what the learner WRITES. A CHOICE question without an
  // explanation box has nothing to count.
  const counted = !isChoice || !!question.choice?.explainLabel?.trim();

  return (
    <Paper
      variant="outlined"
      component="section"
      aria-labelledby={headingId}
      sx={{ p: { xs: 2, md: 3 }, mb: 2, borderRadius: `${tokens.radius.lg}px` }}
    >
      <Stack direction="row" sx={{ gap: 1.5, alignItems: "flex-start", mb: 2 }}>
        <Box
          aria-hidden
          sx={{
            flexShrink: 0,
            width: 36,
            height: 36,
            borderRadius: `${tokens.radius.sm}px`,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            display: "grid",
            placeItems: "center",
            fontFamily: "var(--font-display)",
            fontWeight: 700,
          }}
        >
          {index + 1}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography id={headingId} component="h3" variant="h6" sx={{ lineHeight: 1.3 }}>
            {title}
          </Typography>
          {rest ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ whiteSpace: "pre-wrap", mt: 0.25 }}
            >
              {rest}
            </Typography>
          ) : null}
        </Box>
        {question.maxPoints > 0 ? (
          <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0, pt: 0.75 }}>
            {t("courses.assignment.questionPoints", { count: question.maxPoints })}
          </Typography>
        ) : null}
      </Stack>

      {question.context ? (
        <Stack direction="row" sx={{ gap: 1.5, alignItems: "flex-start", mb: 2 }}>
          <Box
            aria-hidden
            sx={{
              flexShrink: 0,
              width: 40,
              height: 40,
              borderRadius: "50%",
              bgcolor: "warning.100",
              color: "warning.dark",
              display: "grid",
              placeItems: "center",
            }}
          >
            <UserCircleIcon size={22} />
          </Box>
          <Box
            sx={{
              flex: 1,
              minWidth: 0,
              bgcolor: "warning.50",
              px: 2,
              py: 1.5,
              borderRadius: `4px ${tokens.radius.lg}px ${tokens.radius.lg}px ${tokens.radius.lg}px`,
            }}
          >
            <Typography
              variant="caption"
              sx={{ fontWeight: 700, color: "warning.dark", display: "block" }}
            >
              {t("courses.assignment.scenarioLabel")}
            </Typography>
            <Typography variant="body1" sx={{ whiteSpace: "pre-wrap" }}>
              {question.context}
            </Typography>
          </Box>
        </Stack>
      ) : null}

      {isChoice ? (
        <ChoiceInput
          question={question}
          index={index}
          value={value}
          onChange={onChange}
          disabled={disabled}
        />
      ) : question.inputKind === "SHORT" ? (
        <ModernTextField
          fullWidth
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t("courses.assignment.textPlaceholder")}
          placeholder={t("courses.assignment.textPlaceholder")}
        />
      ) : (
        // A CHOICE answer left over from before the teacher switched this
        // question to LONG must never reach Tiptap as its document.
        <SubmissionEditor
          initialContent={isChoiceAnswer(value) ? null : (value ?? null)}
          onChange={onChange}
          disabled={disabled}
        />
      )}

      {counted ? <LimitCounter question={question} value={value} /> : null}

      {question.hint ? (
        <Box sx={{ mt: 2, pt: 1, borderTop: 1, borderColor: "divider", borderTopStyle: "dashed" }}>
          <ModernButton
            buttonVariant="ghost"
            size="small"
            startIcon={<LightbulbIcon size={18} />}
            aria-expanded={hintOpen}
            aria-controls={hintOpen ? hintId : undefined}
            onClick={() => setHintOpen((v) => !v)}
          >
            {hintOpen ? t("courses.assignment.hideHint") : t("courses.assignment.showHint")}
          </ModernButton>
          <Collapse in={hintOpen} unmountOnExit>
            <Typography
              id={hintId}
              variant="body2"
              color="text.secondary"
              sx={{ mt: 1, whiteSpace: "pre-wrap" }}
            >
              {question.hint}
            </Typography>
          </Collapse>
        </Box>
      ) : null}
    </Paper>
  );
}

function ChoiceInput({
  question,
  index,
  value,
  onChange,
  disabled,
}: {
  question: PublicAssignmentQuestion;
  index: number;
  value: unknown;
  onChange: (v: unknown) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const choice = question.choice;
  if (!choice) return null;
  // Any other shape (an old string answer from before the teacher switched the
  // question to CHOICE) starts empty instead of crashing.
  const current: ChoiceAnswer = isChoiceAnswer(value) ? value : { selected: [] };
  const emit = (patch: Partial<ChoiceAnswer>) => onChange({ ...current, ...patch });

  const toggle = (id: string) => {
    const picked = new Set(current.selected);
    if (choice.multiple) {
      if (!picked.delete(id)) picked.add(id);
    } else {
      picked.clear();
      picked.add(id);
    }
    // Option order, not click order. An id whose option was deleted drops out here.
    emit({ selected: choice.options.filter((o) => picked.has(o.id)).map((o) => o.id) });
  };

  return (
    <>
      <Box
        role={choice.multiple ? "group" : "radiogroup"}
        aria-label={splitPrompt(question.prompt).title}
        sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.5 }}
      >
        {choice.options.map((o) => (
          <ChoiceOptionCard
            key={o.id}
            text={o.text}
            description={o.description}
            checked={current.selected.includes(o.id)}
            multiple={choice.multiple}
            disabled={!!disabled}
            onToggle={() => toggle(o.id)}
          />
        ))}
      </Box>

      {choice.allowOther ? (
        <Box sx={{ mt: 1.5 }}>
          <ModernTextField
            id={`assignment-q${index}-other`}
            label={choice.otherLabel?.trim() || t("courses.assignment.otherDefault")}
            labelPlacement="above"
            fullWidth
            disabled={disabled}
            value={typeof current.other === "string" ? current.other : ""}
            onChange={(e) => emit({ other: e.target.value })}
            slotProps={{ htmlInput: { maxLength: MAX_CHOICE_OTHER_CHARS } }}
          />
        </Box>
      ) : null}

      {choice.explainLabel?.trim() ? (
        <Box sx={{ mt: 1.5 }}>
          <ModernTextField
            id={`assignment-q${index}-explain`}
            label={choice.explainLabel}
            labelPlacement="above"
            fullWidth
            multiline
            minRows={3}
            disabled={disabled}
            value={typeof current.text === "string" ? current.text : ""}
            onChange={(e) => emit({ text: e.target.value })}
            // The submit route refuses anything longer with a 400 (D-422).
            slotProps={{ htmlInput: { maxLength: MAX_CHOICE_TEXT_CHARS } }}
          />
        </Box>
      ) : null}
    </>
  );
}

function LimitCounter({ question, value }: { question: PublicAssignmentQuestion; value: unknown }) {
  const hasWords = question.minWords != null || question.maxWords != null;
  const hasChars = question.minChars != null || question.maxChars != null;
  if (!hasWords && !hasChars) return null;
  return (
    <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 2, mt: 0.5 }}>
      {hasWords ? (
        <Count
          count={answerWordCount(value)}
          min={question.minWords}
          max={question.maxWords}
          maxKey="courses.assignment.wordCount"
          minKey="courses.assignment.wordCountMin"
        />
      ) : null}
      {hasChars ? (
        <Count
          count={answerCharCount(value)}
          min={question.minChars}
          max={question.maxChars}
          maxKey="courses.assignment.charCount"
          minKey="courses.assignment.charCountMin"
        />
      ) : null}
    </Stack>
  );
}

function Count({
  count,
  min,
  max,
  maxKey,
  minKey,
}: {
  count: number;
  min?: number;
  max?: number;
  maxKey: string;
  minKey: string;
}) {
  const { t } = useTranslation();
  const over = max != null && count > max;
  // Only nag about the minimum once they have started writing — an untouched
  // box showing a warning reads as an error the student caused.
  const under = min != null && count > 0 && count < min;
  return (
    <Typography
      variant="caption"
      sx={{
        fontVariantNumeric: "tabular-nums",
        color: over || under ? "warning.main" : "text.secondary",
        fontWeight: over || under ? 700 : 500,
      }}
    >
      {max != null ? t(maxKey, { count, max }) : t(minKey, { count, min: min ?? 0 })}
    </Typography>
  );
}
