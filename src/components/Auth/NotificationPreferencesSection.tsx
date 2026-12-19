"use client";

import { Box, CircularProgress, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernPanel from "@/components/ModernPanel";
import ModernToggle from "@/components/ModernToggle";
import ModernMarginRow from "@/components/ModernMarginRow";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";

/**
 * Notification consent on the account page. Toggles `marketingOptIn` — ads / sale
 * campaigns reach a user only when this is on (transactional/system always show).
 *
 * D-323: a failed PATCH used to revert the switch and say nothing, so a
 * rate-limited save (429 with real prose) was indistinguishable from a broken
 * control. The revert stays — it must, or the UI would claim a consent state
 * the server never stored — but it is now accompanied by the reason.
 */
export default function NotificationPreferencesSection() {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [optIn, setOptIn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const { formError, formErrorProps, applyError, reset } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    idPrefix: "notif-prefs",
    fallbacks: {
      form: t("account.notifications.saveFailed"),
      system: t("account.notifications.saveFailed"),
    },
  });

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
    reset();
    try {
      const res = await fetch("/api/notifications/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketingOptIn: next }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.success !== true) {
        setOptIn(prev ?? false); // revert on failure
        applyError(json, res.status);
      }
    } catch {
      setOptIn(prev ?? false);
      snackbar.error(t("errors.network"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModernPanel
      title={t("account.notifications.title")}
      description={t("account.notifications.description")}
    >
      {formError ? (
        <ModernAlert severity="error" sx={{ mb: 2 }} onClose={reset} {...formErrorProps}>
          {formError}
        </ModernAlert>
      ) : null}
      {optIn === null ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
          <CircularProgress size={22} />
        </Box>
      ) : (
        <ModernMarginRow margin={t("account.notifications.marginLabel")}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <ModernToggle
              checked={optIn}
              disabled={saving}
              onChange={(e) => toggle(e.target.checked)}
              label={t("account.notifications.marketing")}
            />
            {saving ? <CircularProgress size={16} /> : null}
          </Box>
          <Typography variant="caption" sx={{ color: "text.secondary", display: "block", mt: 0.5 }}>
            {t("account.notifications.marketingHint")}
          </Typography>
        </ModernMarginRow>
      )}
    </ModernPanel>
  );
}
