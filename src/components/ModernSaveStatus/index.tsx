"use client";

import { CheckCircleIcon } from "@/components/icons";
import { Box, Stack, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Shared save-state indicator for the authoring editors (block editor, quiz
 * editor). Unsaved → amber dot + label; synced/saved → green check + label.
 */
export default function ModernSaveStatus({
  dirty,
  savedAt,
}: {
  dirty: boolean;
  savedAt?: string | null;
}) {
  const { t } = useTranslation();

  if (dirty) {
    return (
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.75 }}>
        <Box
          sx={{ width: 9, height: 9, borderRadius: "50%", bgcolor: "warning.main", flexShrink: 0 }}
        />
        <Typography variant="caption" sx={{ color: "warning.dark", fontWeight: 600 }}>
          {t("editor.block.unsaved")}
        </Typography>
      </Stack>
    );
  }

  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 0.75 }}>
      <CheckCircleIcon size={16} data-testid="check-circle-icon" sx={{ color: "success.main" }} />
      <Typography variant="caption" sx={{ color: "success.main", fontWeight: 600 }}>
        {savedAt ? t("editor.block.savedAt", { time: savedAt }) : t("editor.block.synced")}
      </Typography>
    </Stack>
  );
}
