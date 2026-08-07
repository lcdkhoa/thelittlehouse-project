"use client";

import { Box, Button, Link as MuiLink, Stack } from "@mui/material";
import AuthTextField from "@/components/Auth/AuthTextField";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useRouter } from "nextjs-toploader/app";
import { Suspense, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import { AUTH } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

function ResetPasswordInner() {
  const router = useRouter();
  const { t } = useTranslation();
  const params = useSearchParams();
  const token = params.get("token");
  const tokenError = params.get("error");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError(t("auth.reset.mismatch"));
      return;
    }
    if (!token) {
      setError(t("auth.reset.invalidLink"));
      return;
    }
    setPending(true);
    try {
      const { error } = await authClient.resetPassword({ newPassword: password, token });
      if (error) throw new Error(error.message ?? t("auth.reset.resetFailed"));
      router.push(`${AUTH.routes.signIn}?reset=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
    } finally {
      setPending(false);
    }
  };

  if (tokenError || !token) {
    return (
      <AuthShell
        panel="reset"
        title={t("auth.reset.invalidTitle")}
        footer={
          <MuiLink component={Link} href="/forgot-password">
            {t("auth.reset.requestNewLink")}
          </MuiLink>
        }
      >
        <ModernAlert severity="error">{t("auth.reset.invalidBody")}</ModernAlert>
      </AuthShell>
    );
  }

  return (
    <AuthShell panel="reset" title={t("auth.reset.title")} subtitle={t("auth.reset.subtitle")}>
      <Box component="form" onSubmit={submit}>
        <Stack spacing={2}>
          {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
          <AuthTextField
            label={t("auth.reset.newPassword")}
            kind="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
            helperText={t("auth.signup.passwordHint")}
            fullWidth
          />
          <AuthTextField
            label={t("auth.reset.confirmPassword")}
            kind="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
            autoComplete="new-password"
            fullWidth
          />
          <Button
            type="submit"
            variant="contained"
            size="large"
            loading={pending}
            loadingPosition="start"
            fullWidth
          >
            {pending ? t("common.saving") : t("auth.reset.title")}
          </Button>
        </Stack>
      </Box>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordInner />
    </Suspense>
  );
}
