"use client";

import { Box, CircularProgress, Link as MuiLink, Stack } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useEffect, useState } from "react";
import { useBrand } from "@/brands/BrandContext";
import QrLogin from "@/components/Auth/QrLogin";
import SocialButtons from "@/components/Auth/SocialButtons";
import SpamFolderNotice from "@/components/Auth/SpamFolderNotice";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import AuthTextField from "@/components/Auth/AuthTextField";
import { ArrowIcon } from "@/components/icons";
import { AUTH, HOME } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";
import { readNextParam, safeNextPath } from "@/lib/safe-next";

/**
 * Post-login destination: honor a `?next=` set by the auth gate, but only for
 * safe in-app paths (avoid open redirects). Falls back to the home page (HOME = "/"),
 * where the server routes the user based on role (homeFor(role)) (D-433).
 *
 * Luật lọc nằm ở `@/lib/safe-next` chứ không còn ở đây (2026-08-16): trước đó nó
 * là hàm riêng của file này, nên nút đăng nhập Google (`SocialButtons`) không
 * với tới được và luôn đi về `DEFAULT_ROUTE` — người nhận link chia sẻ đăng nhập
 * xong bị thả về /courses.
 */
function nextTarget(): string {
  /* v8 ignore next -- nextTarget is only called from the client-only submit
   * handler (after a user interaction in the browser), so `window` is always
   * defined at call time; this SSR guard is defensive and unreachable in
   * practice without deleting the jsdom global, which would break RTL itself. */
  if (typeof window === "undefined") return HOME;
  return safeNextPath(readNextParam(window.location.search)) ?? HOME;
}

/**
 * The sign-in form (password / magic-link / QR modes + social buttons),
 * extracted from /login (D-154) so brand landings can embed it directly in
 * their hero. Social buttons follow the brand's `socialLogin` flag — OAuth
 * redirect URIs are only registered for the default brand's domain.
 */
export default function LoginForm() {
  const router = useRouter();
  const { t } = useTranslation();
  const { flags } = useBrand();
  const [mode, setMode] = useState<"password" | "magic" | "qr">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState(false);

  // Better Auth chuyển hướng thất bại về `errorCallbackURL` kèm ?error=<code>
  // (oauth2/errors.mjs; khoảng trắng thành `_`). `account_not_linked` là ca duy
  // nhất người dùng tự gỡ được, nên chỉ dịch mã đó; mã khác im lặng để không doạ
  // người dùng bằng chuỗi máy móc. Danh sách trắng, không phải catch-all.
  //
  // Đọc bằng `new URLSearchParams(window.location.search)` theo tiền lệ
  // `nextTarget()` ở trên, KHÔNG dùng `useSearchParams` (App Router bắt phải có
  // ranh giới Suspense bao ngoài). Đặt trong useEffect vì đọc `window` lúc render
  // gây lệch hydrate.
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [magicNoAccount, setMagicNoAccount] = useState(false);
  const [signUpHref, setSignUpHref] = useState<string>(AUTH.routes.signUp);

  useEffect(() => {
    const safe = safeNextPath(readNextParam(window.location.search));
    if (safe) {
      setSignUpHref(`${AUTH.routes.signUp}?next=${encodeURIComponent(safe)}`);
    }
  }, []);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code === "account_not_linked") setOauthError(t("auth.social.accountNotLinked"));
    if (code === "new_user_signup_disabled") setMagicNoAccount(true);
  }, [t]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    const next = nextTarget();
    try {
      if (mode === "magic") {
        const { error } = await authClient.signIn.magicLink({
          email,
          callbackURL: next,
          errorCallbackURL: AUTH.routes.signIn,
        });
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
        if (error.code === "TEMP_PASSWORD_EXPIRED") {
          throw new Error(t("errors.domain.TEMP_PASSWORD_EXPIRED"));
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

  if (mode === "qr") {
    return (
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
    );
  }

  if (magicSent) {
    return (
      <Stack spacing={2}>
        <ModernAlert severity="success">
          {t("auth.login.magicSentPrefix")} <b>{email}</b>. {t("auth.login.magicSentSuffix")}
        </ModernAlert>
        <SpamFolderNotice />
      </Stack>
    );
  }

  return (
    <>
      {flags.socialLogin ? <SocialButtons disabled={pending} /> : null}
      {magicNoAccount ? (
        <ModernAlert severity="info" sx={{ mb: 2 }}>
          <b>{t("auth.login.magicNoAccountTitle")}</b>
          <br />
          {t("auth.login.magicNoAccountBody")}{" "}
          <MuiLink
            component={Link}
            href={signUpHref}
            variant="body2"
            underline="hover"
            sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
          >
            {t("auth.login.magicNoAccountCta")}
            <ArrowIcon size={14} aria-hidden />
          </MuiLink>
        </ModernAlert>
      ) : null}
      {oauthError ? (
        <ModernAlert severity="warning" sx={{ mb: 2 }}>
          {oauthError}
        </ModernAlert>
      ) : null}
      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
      <Box component="form" onSubmit={submit}>
        <Stack spacing={2}>
          <AuthTextField
            label={t("common.email")}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
          {mode === "password" ? (
            <AuthTextField
              label={t("common.password")}
              kind="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          ) : null}
          <ModernButton
            type="submit"
            buttonVariant="primary"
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
          </ModernButton>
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
  );
}
