"use client";

import { Box, Stack, Typography } from "@mui/material";
import { BookOpenIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import type { AnswerKeyEntry } from "@/hooks/useAssignmentAnswerKey";
import { tokens } from "@/styles/color";

/** The teacher's reference answer for ONE question, under the learner's own answer. */
export default function AssignmentAnswerKey({ entry }: { entry: AnswerKeyEntry | undefined }) {
  const { t } = useTranslation();
  const sample = entry?.sample?.trim() || null;
  const explanation = entry?.explanation?.trim() || null;
  if (!sample && !explanation) return null;
  return (
    <Box
      component="section"
      sx={{ mt: 1.5, p: 2, bgcolor: "action.hover", borderRadius: `${tokens.radius.md}px` }}
    >
      <Stack
        component="h4"
        direction="row"
        sx={{ m: 0, mb: 1, alignItems: "center", gap: 1, typography: "subtitle2" }}
      >
        <BookOpenIcon size={18} />
        {t("courses.assignment.answerKeyTitle")}
      </Stack>
      {sample ? (
        <>
          <Typography variant="caption" color="text.secondary">
            {t("courses.assignment.hintsSampleLabel")}
          </Typography>
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap", mb: explanation ? 1 : 0 }}>
            {sample}
          </Typography>
        </>
      ) : null}
      {explanation ? (
        <>
          <Typography variant="caption" color="text.secondary">
            {t("courses.assignment.hintsExplanationLabel")}
          </Typography>
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
            {explanation}
          </Typography>
        </>
      ) : null}
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
        {t("courses.assignment.answerKeyNote")}
      </Typography>
    </Box>
  );
}
