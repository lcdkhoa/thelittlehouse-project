"use client";

import { Box, Paper, Stack, Typography } from "@mui/material";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

/**
 * Change-password section on the /account page.
 * Validates confirm-match client-side; delegates verification + update to
 * POST /api/account/password → Better Auth changePassword.
 */
export default function ChangePasswordSection() {
  const { t } = useTranslation();
  const snackbar = useSnackbar();

  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirm: "",
  });
  const [changing, setChanging] = useState(false);
  const [mismatch, setMismatch] = useState(false);

  const handleChange = async () => {
    setMismatch(false);
    if (form.newPassword !== form.confirm) {
      setMismatch(true);
      return;
    }
    setChanging(true);
    try {
      const res = await fetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: form.currentPassword,
          newPassword: form.newPassword,
        }),
      });
      const json = await res.json();
      if (json.success) {
        snackbar.success(t("account.password.changed"));
        setForm({ currentPassword: "", newPassword: "", confirm: "" });
      } else {
        const msg =
          res.status === 400 &&
          typeof json.error === "string" &&
          json.error.toLowerCase().includes("current")
            ? t("account.password.wrongCurrent")
            : (json.error ?? t("account.password.changeFailed"));
        snackbar.error(msg);
      }
    } catch {
      snackbar.error(t("account.password.changeFailed"));
    } finally {
      setChanging(false);
    }
  };

  return (
    <Paper
      elevation={1}
      sx={{ p: 3, borderRadius: "16px", border: "1px solid", borderColor: "divider" }}
    >
      <Typography variant="h6" sx={{ mb: 3 }}>
        {t("account.password.title")}
      </Typography>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
          gap: 2,
        }}
      >
        <ModernTextField
          kind="password"
          label={t("account.password.current")}
          value={form.currentPassword}
          onChange={(e) => setForm((f) => ({ ...f, currentPassword: e.target.value }))}
          required
          autoComplete="current-password"
          fullWidth
          sx={{ gridColumn: { sm: "span 2" } }}
        />
        <ModernTextField
          kind="password"
          label={t("account.password.newPassword")}
          value={form.newPassword}
          onChange={(e) => setForm((f) => ({ ...f, newPassword: e.target.value }))}
          required
          autoComplete="new-password"
          fullWidth
        />
        <ModernTextField
          kind="password"
          label={t("account.password.confirm")}
          value={form.confirm}
          onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))}
          error={mismatch}
          helperText={mismatch ? t("account.password.mismatch") : undefined}
          required
          autoComplete="new-password"
          fullWidth
        />
      </Box>

      <Stack direction="row" sx={{ justifyContent: "flex-end", mt: 3 }}>
        <ModernButton
          buttonVariant="primary"
          onClick={handleChange}
          disabled={changing || !form.currentPassword || !form.newPassword || !form.confirm}
        >
          {changing ? t("account.password.changing") : t("account.password.title")}
        </ModernButton>
      </Stack>
    </Paper>
  );
}
