"use client";

import { Link as MuiLink, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import AuthTextField from "@/components/Auth/AuthTextField";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { KeyIcon, LogInIcon, SendIcon } from "@/components/icons";
import { AUTH } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { authClient } from "@/lib/auth-client";
import { resolveFieldError, serverErrorText } from "@/lib/resolve-field-error";
import { authCallbackNext } from "@/lib/safe-next";

export default function ConfirmVerifyForm({
  token,
  next,
  email,
  linkStatus,
}: {
  /** The signed token from the verification link. */
  token: string | null;
  /** Same-origin path to resume on after signing in (the auth flow's `next`). */
  next: string | null;
  /** WHICH address is being verified — decoded from the token on the server
   *  (spec §3.1.3). `?email=` is never trusted. */
  email: string | null;
  /** Whether the link decoded on the server is still usable. */
  linkStatus: "valid" | "expired" | "invalid";
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const passwordRef = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  // Resend fallback only: used when the server could not decode the address
  // from the token (invalid / expired link) and we must ask for it.
  const [emailInput, setEmailInput] = useState("");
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
      if (response.status >= 500) {
        snackbar.error(t("errors.generic"));
        return;
      }
      const json = await response.json();
      if (response.ok) {
        window.location.assign(json.data.next);
        return;
      }
      // Throttled: the server sends no code worth mapping to a field.
      if (response.status === 429) {
        setFormError(t("auth.verifyConfirm.tooManyAttempts"));
        return;
      }
      if (json.field === "password") {
        setFieldError(resolveFieldError(t, json.error));
        passwordRef.current?.focus();
        return;
      }
      if (json.error === "ALREADY_VERIFIED") {
        // The link was already used — keep the flow's `next` so the learner still
        // lands where they were headed after signing in.
        router.replace(
          next ? `${AUTH.routes.signIn}?next=${encodeURIComponent(next)}` : AUTH.routes.signIn,
        );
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
    const address = email ?? emailInput;
    if (!address) return;
    setResending(true);
    try {
      const { error } = await authClient.sendVerificationEmail({
        email: address,
        callbackURL: authCallbackNext(next),
      });
      if (error) throw new Error(error.message ?? t("auth.verify.resendFailed"));
      snackbar.success(t("auth.verify.resent"));
    } catch {
      snackbar.error(t("auth.verify.resendFailed"));
    } finally {
      setResending(false);
    }
  };

  const resendBlock = (
    <Stack spacing={2}>
      {email ? null : (
        <AuthTextField
          id="verify-confirm-email"
          type="email"
          label={t("auth.verifyConfirm.emailLabel")}
          value={emailInput}
          onChange={(event) => setEmailInput(event.target.value)}
          autoComplete="email"
        />
      )}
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
  );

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
      ) : linkStatus !== "valid" ? (
        <Stack spacing={2}>
          <ModernAlert severity="error">
            {serverErrorText(t, "VERIFY_LINK_INVALID", t("errors.generic"))}
          </ModernAlert>
          {resendBlock}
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
              {resendBlock}
            </Stack>
          ) : null}
          <form noValidate onSubmit={submit}>
            <Stack spacing={2}>
              {email ? (
                <AuthTextField
                  id="verify-confirm-email-display"
                  label={t("auth.verifyConfirm.emailLabel")}
                  value={email}
                  autoComplete="username"
                  slotProps={{ htmlInput: { readOnly: true } }}
                />
              ) : null}
              <AuthTextField
                id="verify-confirm-password"
                kind="password"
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
              <KeyIcon size={16} sx={{ verticalAlign: "middle", mr: 0.5 }} />
              {t("auth.verifyConfirm.notYouLink")}
            </MuiLink>
          </Typography>
        </>
      )}
    </AuthShell>
  );
}
