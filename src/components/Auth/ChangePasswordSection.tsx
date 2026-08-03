"use client";

import { Box, Stack } from "@mui/material";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "@/components/ModernPanel";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { resolveFieldError } from "@/lib/resolve-field-error";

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
        // Temporary until this form is retrofitted to useFormErrors (Phase 2+).
        // handleApiError now returns i18n keys — never show the raw key.
        const msg =
          res.status === 400 &&
          typeof json.error === "string" &&
          json.error.toLowerCase().includes("current")
            ? t("account.password.wrongCurrent")
            : typeof json.error === "string"
              ? resolveFieldError(t, json.error)
              : t("account.password.changeFailed");
        snackbar.error(msg);
      }
    } catch {
      snackbar.error(t("account.password.changeFailed"));
    } finally {
      setChanging(false);
    }
  };

  return (
    <ModernPanel
      title={t("account.password.title")}
      description={t("account.password.hint")}
      bodyPadding={false}
    >
      {/* Its own <form>, separate from the profile form above, so Chrome cannot
          treat a profile text input as the "username" half of a login pair.
          All three fields declare new-password: `off` does not stop Chrome
          filling a saved password, and `current-password` actively invites it.
          Deliberate trade-off — the owner wants no autofill at all here, so a
          password manager can no longer offer to fill the current password. */}
      <Box
        component="form"
        autoComplete="off"
        onSubmit={(e: React.FormEvent) => e.preventDefault()}
      >
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            gap: 2,
            p: { xs: 2, sm: 2.5 },
          }}
        >
          <ModernTextField
            kind="password"
            label={t("account.password.current")}
            value={form.currentPassword}
            onChange={(e) => setForm((f) => ({ ...f, currentPassword: e.target.value }))}
            required
            autoComplete="new-password"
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

        <Stack
          direction="row"
          sx={{
            justifyContent: "flex-end",
            px: { xs: 2, sm: 2.5 },
            py: 1.75,
            bgcolor: "background.body",
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          <ModernButton
            buttonVariant="primary"
            onClick={handleChange}
            disabled={changing || !form.currentPassword || !form.newPassword || !form.confirm}
          >
            {changing ? t("account.password.changing") : t("account.password.title")}
          </ModernButton>
        </Stack>
      </Box>
    </ModernPanel>
  );
}
