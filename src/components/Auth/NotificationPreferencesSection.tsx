"use client";

import {
  Box,
  CircularProgress,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import { useEffect, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Notification consent on the account page. Toggles `marketingOptIn` — ads / sale
 * campaigns reach a user only when this is on (transactional/system always show).
 */
export default function NotificationPreferencesSection() {
  const { t } = useTranslation();
  const [optIn, setOptIn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/notifications/preferences", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (active && json?.success) setOptIn(Boolean(json.data.marketingOptIn));
      })
      .catch(() => {
        if (active) setOptIn(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggle = async (next: boolean) => {
    const prev = optIn;
    setOptIn(next); // optimistic
    setSaving(true);
    try {
      const res = await fetch("/api/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketingOptIn: next }),
      });
      if (!res.ok) setOptIn(prev ?? false); // revert on failure
    } catch {
      setOptIn(prev ?? false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Paper
      elevation={1}
      sx={{ p: 3, mt: 3, borderRadius: "16px", border: "1px solid", borderColor: "divider" }}
    >
      <Typography variant="h6" sx={{ mb: 0.5 }}>
        {t("account.notifications.title")}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t("account.notifications.description")}
      </Typography>
      {optIn === null ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
          <CircularProgress size={22} />
        </Box>
      ) : (
        <Stack spacing={1}>
          <FormControlLabel
            control={
              <Switch
                checked={optIn}
                disabled={saving}
                onChange={(e) => toggle(e.target.checked)}
              />
            }
            label={t("account.notifications.marketing")}
          />
        </Stack>
      )}
    </Paper>
  );
}
