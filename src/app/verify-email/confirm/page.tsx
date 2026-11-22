"use client";

import { Link as MuiLink, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import AuthTextField from "@/components/Auth/AuthTextField";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { KeyIcon, LogInIcon, SendIcon } from "@/components/icons";
import { AUTH, HOME } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { authClient } from "@/lib/auth-client";
import { resolveFieldError, serverErrorText } from "@/lib/resolve-field-error";

function VerifyEmailConfirmInner() {
  const token = useSearchParams().get("token");
  const next = useSearchParams().get("next");
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const passwordRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showResend, setShowResend] = useState(false);
  const [pending, setPending] = useState(false);
  const [resending, setResending] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) return;
    if (!password) {
      setFieldError(t("auth.verifyConfirm.passwordRequired"));
      passwordRef.current?.focus();
      return;
    }
    setFieldError(null);
    setFormError(null);
    setShowResend(false);
    setPending(true);
    try {
      const response = await fetch("/api/account/verify-email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password, next: next ?? undefined }),
      });
      const json = await response.json();
      if (response.ok) {
        window.location.assign(json.data.next);
        return;
      }
      if (json.field === "password") {
        setFieldError(resolveFieldError(t, json.error));
        passwordRef.current?.focus();
        return;
      }
      if (json.error === "ALREADY_VERIFIED") {
        router.replace(AUTH.routes.signIn);
        return;
      }
      if (json.error === "VERIFY_LINK_INVALID") {
        setFormError(serverErrorText(t, json.error, t("errors.generic")));
        setShowResend(true);
        return;
      }
      setFormError(serverErrorText(t, json.error, t("errors.generic")));
    } catch {
      snackbar.error(t("errors.network"));
    } finally {
      setPending(false);
    }
  };

  const resend = async () => {
    if (!email) return;
    setResending(true);
    try {
      const { error } = await authClient.sendVerificationEmail({
        email,
        callbackURL: next ?? HOME,
      });
      if (error) throw new Error(error.message ?? t("auth.verify.resendFailed"));
      snackbar.success(t("auth.verify.resent"));
    } catch {
      snackbar.error(t("auth.verify.resendFailed"));
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthShell
      panel="verify"
      title={t("auth.verifyConfirm.title")}
      subtitle={t("auth.verifyConfirm.subtitle")}
      footer={
        <MuiLink component={Link} href={AUTH.routes.signIn}>
          {t("auth.login.backToSignIn")}
        </MuiLink>
      }
    >
      {!token ? (
        <Stack spacing={2}>
          <ModernAlert severity="error">{t("auth.verifyConfirm.missingToken")}</ModernAlert>
          <MuiLink component={Link} href={AUTH.routes.verify} sx={{ textAlign: "center" }}>
            {t("auth.verify.resend")}
          </MuiLink>
        </Stack>
      ) : (
        <>
          {formError ? (
            <ModernAlert severity="error" sx={{ mb: 2 }}>
              {formError}
            </ModernAlert>
          ) : null}
          {showResend ? (
            <Stack spacing={2} sx={{ mb: 2 }}>
              <AuthTextField
                id="verify-confirm-email"
                type="email"
                label={t("auth.verifyConfirm.emailLabel")}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
              />
              <ModernButton
                buttonVariant="secondary"
                startIcon={<SendIcon />}
                loading={resending}
                onClick={resend}
                fullWidth
              >
                {t("auth.verify.resend")}
              </ModernButton>
            </Stack>
          ) : null}
          <form noValidate onSubmit={submit}>
            <Stack spacing={2}>
              <AuthTextField
                id="verify-confirm-password"
                type="password"
                autoComplete="current-password"
                label={t("auth.verifyConfirm.passwordLabel")}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (fieldError) setFieldError(null);
                }}
                error={Boolean(fieldError)}
                helperText={fieldError ?? undefined}
                inputRef={passwordRef}
              />
              <ModernButton type="submit" fullWidth loading={pending} startIcon={<LogInIcon />}>
                {t("auth.verifyConfirm.submit")}
              </ModernButton>
            </Stack>
          </form>
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", mt: 2 }}>
            {t("auth.verifyConfirm.notYouPrefix")}{" "}
            <MuiLink component={Link} href="/forgot-password">
              <KeyIcon fontSize="inherit" sx={{ verticalAlign: "middle", mr: 0.5 }} />
              {t("auth.verifyConfirm.notYouLink")}
            </MuiLink>
          </Typography>
        </>
      )}
    </AuthShell>
  );
}

export default function VerifyEmailConfirmPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailConfirmInner />
    </Suspense>
  );
}
