"use client";

import { Box, Button, Link as MuiLink, Stack } from "@mui/material";
import AuthTextField from "@/components/Auth/AuthTextField";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import SpamFolderNotice from "@/components/Auth/SpamFolderNotice";
import { AUTH } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      const { error } = await authClient.requestPasswordReset({
        email,
        redirectTo: "/reset-password",
      });
      if (error) throw new Error(error.message ?? t("auth.forgot.requestFailed"));
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      panel="forgot"
      title={t("auth.forgot.title")}
      subtitle={t("auth.forgot.subtitle")}
      footer={
        <MuiLink component={Link} href={AUTH.routes.signIn}>
          {t("auth.login.backToSignIn")}
        </MuiLink>
      }
    >
      {sent ? (
        <Stack spacing={2}>
          <ModernAlert severity="success">
            {t("auth.forgot.sentPrefix")} <b>{email}</b>.
          </ModernAlert>
          <SpamFolderNotice />
        </Stack>
      ) : (
        <Box component="form" onSubmit={submit}>
          <Stack spacing={2}>
            {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
            <AuthTextField
              label={t("common.email")}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
            {/* Spinner BESIDE the verb (D-347/D5) so "Sending…" stays readable —
                same shape LoginForm already used. */}
            <Button
              type="submit"
              variant="contained"
              size="large"
              loading={pending}
              loadingPosition="start"
              fullWidth
            >
              {pending ? t("auth.forgot.sending") : t("auth.forgot.sendLink")}
            </Button>
          </Stack>
        </Box>
      )}
    </AuthShell>
  );
}
