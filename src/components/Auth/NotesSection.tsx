"use client";

import BookmarksOutlinedIcon from "@mui/icons-material/BookmarksOutlined";
import { Box, FormControlLabel, Paper, Stack, Switch, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Tab 4: Notes & Highlights section on the account settings page.
 * Tracks note options, opt-ins, and displays a personal dashboard of notes/bookmarks.
 */
export default function NotesSection() {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(true);

  return (
    <Stack spacing={3}>
      {/* Privacy Opt-in toggle */}
      <Paper
        elevation={1}
        sx={{ p: 3, borderRadius: "16px", border: "1px solid", borderColor: "divider" }}
      >
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "nowrap",
            gap: 2,
          }}
        >
          <Box sx={{ pr: 2 }}>
            <Typography variant="h6" sx={{ mb: 0.5, fontWeight: 700 }}>
              {t("account.notes.title")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("account.notes.description")}
            </Typography>
          </Box>
          <FormControlLabel
            control={
              <Switch
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                color="primary"
              />
            }
            label=""
            sx={{ mr: 0, mt: 0.5 }}
          />
        </Box>
      </Paper>

      {/* Bookmarks/Notes dashboard list empty state */}
      <Paper
        elevation={1}
        sx={{
          p: 3,
          borderRadius: "16px",
          border: "1px solid",
          borderColor: "divider",
          textAlign: "center",
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", py: 2 }}>
          <BookmarksOutlinedIcon sx={{ fontSize: 48, color: "text.secondary", mb: 2 }} />
          <Typography variant="body1" sx={{ fontWeight: 600, mb: 1 }}>
            {t("account.notes.empty")}
          </Typography>
        </Box>
      </Paper>
    </Stack>
  );
}
