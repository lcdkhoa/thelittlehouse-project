"use client";

import { Box, Button, CircularProgress, Link as MuiLink, Stack } from "@mui/material";
import ModernTextField from "@/components/ModernTextField";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import QrLogin from "@/components/Auth/QrLogin";
import SocialButtons from "@/components/Auth/SocialButtons";
import ModernAlert from "@/components/ModernAlert";
import { AUTH, DEFAULT_ROUTE } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

/**
 * Post-login destination: honor a `?next=` set by the auth gate, but only for
 * safe in-app paths (avoid open redirects). Falls back to the course list.
 */
function nextTarget(): string {
  if (typeof window === "undefined") return DEFAULT_ROUTE;
  const next = new URLSearchParams(window.location.search).get("next");
  // Same-origin path only: must start with a single "/" and contain no
  // backslash (browsers normalize "\" → "/", so "/\evil.com" becomes the
  // protocol-relative "//evil.com" — an open redirect). See D-147 review.
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")) return next;
  return DEFAULT_ROUTE;
}

export default function LoginPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const [mode, setMode] = useState<"password" | "magic" | "qr">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    const next = nextTarget();
    try {
      if (mode === "magic") {
        const { error } = await authClient.signIn.magicLink({ email, callbackURL: next });
        if (error) throw new Error(error.message ?? t("auth.login.magicLinkFailed"));
        setMagicSent(true);
        setPending(false);
        return;
      }
      const { error } = await authClient.signIn.email({
        email,
        password,
        callbackURL: next,
      });
      if (error) {
        if (error.code === "EMAIL_NOT_VERIFIED") {
          // Keep `pending` true while navigating away so the button doesn't
          // flash back to its idle label mid-transition.
          router.push(`${AUTH.routes.verify}?email=${encodeURIComponent(email)}`);
          return;
        }
        throw new Error(error.message ?? t("auth.login.signInFailed"));
      }
      // Success: stay in the pending state through the navigation. Resetting
      // `pending` here would briefly revert the button and stutter the transition.
      router.push(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
      setPending(false);
    }
  };

  return (
    <AuthShell
      title={t("common.signIn")}
      subtitle={t("auth.login.subtitle")}
      footer={
        <>
          {t("auth.login.noAccount")}{" "}
          <MuiLink component={Link} href={AUTH.routes.signUp}>
            {t("common.signUp")}
          </MuiLink>
        </>
      }
    >
      {mode === "qr" ? (
        <Stack spacing={2}>
          <QrLogin />
          <MuiLink
            component="button"
            type="button"
            variant="body2"
            onClick={() => setMode("password")}
            sx={{ alignSelf: "center" }}
          >
            {t("auth.login.backToSignIn")}
          </MuiLink>
        </Stack>
      ) : magicSent ? (
        <ModernAlert severity="success">
          {t("auth.login.magicSentPrefix")} <b>{email}</b>. {t("auth.login.magicSentSuffix")}
        </ModernAlert>
      ) : (
        <>
          <SocialButtons disabled={pending} />
          {error ? (
            <ModernAlert severity="error" sx={{ mb: 2 }}>
              {error}
            </ModernAlert>
          ) : null}
          <Box component="form" onSubmit={submit}>
            <Stack spacing={2}>
              <ModernTextField
                label={t("common.email")}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                fullWidth
              />
              {mode === "password" ? (
                <ModernTextField
                  label={t("common.password")}
                  kind="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  fullWidth
                />
              ) : null}
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={pending}
                fullWidth
                startIcon={
                  pending ? <CircularProgress size={18} thickness={5} color="inherit" /> : null
                }
              >
                {pending
                  ? t("common.processing")
                  : mode === "password"
                    ? t("common.signIn")
                    : t("auth.login.sendMagicLink")}
              </Button>
            </Stack>
          </Box>

          <Stack spacing={2} sx={{ mt: 2, alignItems: "center" }}>
            {mode === "password" && (
              <MuiLink component={Link} href="/forgot-password" variant="body2" underline="hover">
                {t("auth.login.forgotPassword")}
              </MuiLink>
            )}

            <Stack
              direction="row"
              spacing={2}
              divider={
                <Box sx={{ width: 4, height: 4, borderRadius: "50%", bgcolor: "text.disabled" }} />
              }
            >
              <MuiLink
                component="button"
                type="button"
                variant="body2"
                underline="hover"
                onClick={() => {
                  setMode(mode === "password" ? "magic" : "password");
                  setError(null);
                }}
              >
                {mode === "password" ? t("auth.login.useMagicLink") : t("auth.login.usePassword")}
              </MuiLink>
              <MuiLink
                component="button"
                type="button"
                variant="body2"
                underline="hover"
                onClick={() => {
                  setMode("qr");
                  setError(null);
                }}
              >
                {t("auth.login.useQr")}
              </MuiLink>
            </Stack>
          </Stack>
        </>
      )}
    </AuthShell>
  );
}
