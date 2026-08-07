"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { LockIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import ModernAlert from "@/components/ModernAlert";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { serverErrorMessage } from "@/lib/resolve-field-error";

/**
 * Password unlock for a gated module. On success records the unlock server-side
 * and refreshes so the now-accessible content renders.
 */
export default function UnlockForm({ moduleId }: { moduleId: string }) {
  const router = useRouter();
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const res = await fetch(`/api/modules/${moduleId}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("courses.unlock.failed"));
      snackbar.success(t("courses.unlock.success"));
      router.refresh();
    } catch (err) {
      setError(serverErrorMessage(t, err, t("courses.unlock.error")));
    } finally {
      setPending(false);
    }
  };

  return (
    <Box component="form" onSubmit={submit} sx={{ maxWidth: 360 }}>
      <Stack spacing={2} sx={{ alignItems: "flex-start" }}>
        <LockIcon size={40} sx={{ color: "text.secondary" }} />
        <Typography variant="h5">{t("courses.unlock.title")}</Typography>
        <Typography variant="body2" color="text.secondary">
          {t("courses.unlock.description")}
        </Typography>
        {error ? (
          <ModernAlert severity="error" sx={{ width: "100%" }}>
            {error}
          </ModernAlert>
        ) : null}
        <ModernTextField
          label={t("courses.unlock.passwordLabel")}
          kind="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          fullWidth
          autoComplete="off"
        />
        <ModernButton type="submit" loading={pending} loadingPosition="start">
          {pending ? t("courses.unlock.submitting") : t("courses.unlock.submit")}
        </ModernButton>
      </Stack>
    </Box>
  );
}
