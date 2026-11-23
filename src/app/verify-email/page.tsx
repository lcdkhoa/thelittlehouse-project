"use client";

import { Button, Link as MuiLink, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import SpamFolderNotice from "@/components/Auth/SpamFolderNotice";
import { AUTH, HOME } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { authClient } from "@/lib/auth-client";

function VerifyEmailInner() {
  const email = useSearchParams().get("email") ?? "";
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resend = async () => {
    if (!email) return;
    setError(null);
    setPending(true);
    try {
      const { error } = await authClient.sendVerificationEmail({
        email,
        callbackURL: HOME,
      });
      if (error) throw new Error(error.message ?? t("auth.verify.resendFailed"));
      snackbar.success(t("auth.verify.resent"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      panel="verify"
      title={t("auth.verify.title")}
      subtitle={email ? undefined : t("auth.verify.subtitleNoEmail")}
      footer={
        <MuiLink component={Link} href={AUTH.routes.signIn}>
          {t("auth.login.backToSignIn")}
        </MuiLink>
      }
    >
      <Stack spacing={2}>
        {email ? (
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
            {t("auth.verify.sentPrefix")} <b>{email}</b>. {t("auth.verify.sentSuffix")}
          </Typography>
        ) : null}
        {email ? (
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
            {t("auth.verify.passwordHint")}
          </Typography>
        ) : null}
        <SpamFolderNotice />
        {error ? <ModernAlert severity="error">{error}</ModernAlert> : null}
        {email ? (
          <Button
            variant="outlined"
            onClick={resend}
            loading={pending}
            loadingPosition="start"
            fullWidth
          >
            {pending ? t("auth.forgot.sending") : t("auth.verify.resend")}
          </Button>
        ) : null}
      </Stack>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailInner />
    </Suspense>
  );
}
