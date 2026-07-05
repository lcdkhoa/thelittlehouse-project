"use client";

import { HelpOutlineOutlined } from "@mui/icons-material";
import { Button, Chip, Paper, Stack, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

/**
 * Q&A / support placeholder (D-147): a "coming soon" sidebar card reserving the
 * spot for the future support Q&A feature. No route, no API — pure placeholder.
 */
export default function QaPlaceholderCard() {
  const { t } = useTranslation();
  return (
    <Paper variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px`, p: 2.5 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <HelpOutlineOutlined sx={{ color: "text.secondary" }} />
        <Typography variant="h6" sx={{ fontSize: "1rem" }}>
          {t("courses.overview.qaTitle")}
        </Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        {t("courses.overview.qaBody")}
      </Typography>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center", mt: 1.5 }}>
        <Button size="small" variant="outlined" disabled>
          {t("courses.overview.qaCta")}
        </Button>
        <Chip size="small" variant="outlined" label={t("courses.overview.qaComingSoon")} />
      </Stack>
    </Paper>
  );
}
