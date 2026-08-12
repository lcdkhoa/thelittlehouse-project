"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import { answerWordCount, type PublicAssignmentQuestion } from "@/lib/assignment-questions";
import { useTranslation } from "@/contexts/LocaleContext";
import SubmissionEditor from "./SubmissionEditor";

/**
 * One writing question inside a multi-question assignment (D-256). A SHORT
 * question uses a single-line box and stores a plain string; a LONG one uses
 * `SubmissionEditor` and stores a ProseMirror doc.
 *
 * The word counter is DISPLAY ONLY: going over the limit turns it amber but the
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
  const words = answerWordCount(value);
  const hasLimit = question.maxWords != null || question.minWords != null;
  const over = question.maxWords != null && words > question.maxWords;
  // Only nag about the minimum once they have started writing — an untouched
  // box showing a warning reads as an error the student caused.
  const under = question.minWords != null && words > 0 && words < question.minWords;

  return (
    <Box sx={{ mb: 3 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
        {index + 1}. {question.prompt}
      </Typography>

      {question.inputKind === "SHORT" ? (
        <ModernTextField
          fullWidth
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t("courses.assignment.textPlaceholder")}
          placeholder={t("courses.assignment.textPlaceholder")}
        />
      ) : (
        <SubmissionEditor initialContent={value ?? null} onChange={onChange} disabled={disabled} />
      )}

      {hasLimit ? (
        <Stack direction="row" sx={{ justifyContent: "flex-end", mt: 0.5 }}>
          <Typography
            variant="caption"
            sx={{
              fontVariantNumeric: "tabular-nums",
              color: over || under ? "warning.main" : "text.secondary",
              fontWeight: over || under ? 700 : 500,
            }}
          >
            {question.maxWords != null
              ? t("courses.assignment.wordCount", { count: words, max: question.maxWords })
              : t("courses.assignment.wordCountMin", { count: words, min: question.minWords ?? 0 })}
          </Typography>
        </Stack>
      ) : null}
    </Box>
  );
}
