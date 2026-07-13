"use client";

import { useState } from "react";
import { Stack, TextField, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Blocks a proctored quiz after the learner was away longer than the course's
 * grace threshold (D-182). The only way out is retyping the pledge sentence —
 * `onClose` is deliberately a no-op so Escape and backdrop clicks do nothing, and
 * ModernDialog's × button stays hidden (showClose defaults to false).
 *
 * The quiz countdown keeps running while this is up. That is the point: leaving
 * costs exam time.
 */
export default function PledgeOverlay({
  open,
  pledgeText,
  onSubmit,
}: {
  open: boolean;
  pledgeText: string;
  onSubmit: (typed: string) => boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState(false);

  const attempt = () => {
    if (onSubmit(typed)) {
      setTyped("");
      setError(false);
    } else {
      setError(true);
    }
  };

  return (
    <ModernDialog open={open} onClose={() => {}} title={t("courses.quiz.proctor.pledgeTitle")}>
      <Stack spacing={2}>
        <Typography variant="body2">{t("courses.quiz.proctor.pledgeBody")}</Typography>
        <ModernAlert severity="warning">
          <Typography sx={{ fontWeight: 700 }}>{pledgeText}</Typography>
        </ModernAlert>
        <TextField
          fullWidth
          autoFocus
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setError(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") attempt();
          }}
          label={t("courses.quiz.proctor.pledgeLabel")}
          error={error}
          helperText={error ? t("courses.quiz.proctor.pledgeMismatch") : " "}
        />
        <ModernButton onClick={attempt} disabled={!typed.trim()}>
          {t("courses.quiz.proctor.resume")}
        </ModernButton>
      </Stack>
    </ModernDialog>
  );
}
