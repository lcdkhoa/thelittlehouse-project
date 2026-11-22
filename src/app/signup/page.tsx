"use client";

import { Box, Link as MuiLink, Stack, Typography } from "@mui/material";
import { useBrand } from "@/brands/BrandContext";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useEffect, useRef, useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import AuthTextField from "@/components/Auth/AuthTextField";
import RoleChoiceCard, { ROLE_STEP_KEYS } from "@/components/Auth/RoleChoiceCard";
import SocialButtons from "@/components/Auth/SocialButtons";
import TermsConsent from "@/components/Auth/TermsConsent";
import { AUTH } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";
import { authCallbackNext, readNextParam, safeNextPath } from "@/lib/safe-next";

type SignupRole = "student" | "teacher";

export default function SignupPage() {
  const router = useRouter();
  const { t } = useTranslation();
  const { flags } = useBrand();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<SignupRole>("student");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Cổng chấp nhận điều khoản (D-389, R-04). Chỉ còn áp cho form email ở dưới:
  // tài khoản Google mới KHÔNG nhận con dấu đồng ý ở đây nữa — chúng tick điều
  // khoản tại cổng chọn vai trò /onboarding/role.
  const [accepted, setAccepted] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const consentRef = useRef<HTMLInputElement>(null);
  const [signInHref, setSignInHref] = useState<string>(AUTH.routes.signIn);

  useEffect(() => {
    const safe = safeNextPath(readNextParam(window.location.search));
    if (safe) {
      setSignInHref(`${AUTH.routes.signIn}?next=${encodeURIComponent(safe)}`);
    }
  }, []);

  /** Đặt ô tick vào trạng thái lỗi và đưa con trỏ về đó. */
  const flagConsentError = () => {
    setConsentError(true);
    consentRef.current?.focus();
    // `scrollIntoView` không có trong jsdom, và cũng không có ở mọi trình duyệt
    // cũ — nó là thứ làm đẹp, không được phép làm hỏng cổng.
    consentRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  };

  /**  ⇒ chưa tick: hiện lỗi ngay ở ô tick và đưa con trỏ về đó. */
  const requireConsent = () => {
    if (accepted) return true;
    flagConsentError();
    return false;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requireConsent()) return;
    setError(null);
    setPending(true);
    try {
      const { error } = await authClient.signUp.email({
        name,
        email,
        password,
        // Mapped to `role` server-side in a create hook and clamped (admin not
        // allowed). Sent as `intendedRole` because the admin plugin rejects a
        // literal `role` signup input.
        intendedRole: role,
        // Bắt buộc phía máy chủ (R-04); chỉ tới đây sau khi cổng tick ở trên
        // đã cho qua, nên cờ này luôn là kết quả của một cú tick thật.
        acceptTerms: true,
        callbackURL: authCallbackNext(
          typeof window === "undefined" ? null : readNextParam(window.location.search),
        ),
      } as Parameters<typeof authClient.signUp.email>[0]);
      if (error) {
        // Cổng phía máy chủ từ chối ⇒ hiện ĐÚNG lỗi ở ô tick như cổng client.
        if (error.code === "TERMS_NOT_ACCEPTED" || error.message === "TERMS_NOT_ACCEPTED") {
          flagConsentError();
          return;
        }
        throw new Error(error.message ?? t("auth.signup.signUpFailed"));
      }
      // Email verification is required → no session yet. Guide the user to verify.
      router.push(`${AUTH.routes.verify}?email=${encodeURIComponent(email)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.generic"));
    } finally {
      setPending(false);
    }
  };

  return (
    <AuthShell
      panel="signup"
      title={t("auth.signup.title")}
      subtitle={t("auth.signup.subtitle")}
      footer={
        <>
          {t("auth.signup.haveAccount")}{" "}
          <MuiLink component={Link} href={signInHref}>
            {t("common.signIn")}
          </MuiLink>
        </>
      }
    >
      {/* Cùng điều kiện với LoginForm.tsx:120. Trước D-326 trang này render vô
          điều kiện, nên brand nào tắt `flags.socialLogin` (redirect URI chưa
          đăng ký cho domain riêng của brand đó) vẫn hiện nút Google ở trang ĐĂNG
          KÝ mà trang ĐĂNG NHẬP thì không; bấm vào là redirect_uri_mismatch.
          Không brand nào đang tắt cờ này (D-378), nhưng nhánh phải ở lại — nó là
          thứ chặn đúng bug trên, cho brand white-label kế tiếp. */}
      {flags.socialLogin ? <SocialButtons disabled={pending} /> : null}
      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
      <Box component="form" onSubmit={submit}>
        <Stack spacing={2.25}>
          <AuthTextField
            label={t("common.name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoComplete="name"
          />
          <AuthTextField
            label={t("common.email")}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
          <AuthTextField
            label={t("common.password")}
            kind="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
            helperText={t("auth.signup.passwordHint")}
          />

          <Box>
            <Typography
              variant="caption"
              component="div"
              id="signup-role-label"
              sx={{ mb: 1, fontWeight: 500, color: "text.secondary" }}
            >
              {t("auth.signup.youAre")}
            </Typography>
            {/* Two cards, radio semantics — the group needs its own role so the
                pair is announced as one choice, not two loose buttons. */}
            <Box
              role="radiogroup"
              aria-labelledby="signup-role-label"
              sx={{ display: "flex", gap: 1.25 }}
            >
              {(["student", "teacher"] as const).map((r) => (
                <RoleChoiceCard
                  key={r}
                  role={r}
                  selectable
                  name="signup-role"
                  selected={role === r}
                  onSelect={(next) => setRole(next as SignupRole)}
                  title={t(`auth.signup.${r}`)}
                  description={t(`auth.signup.${r}Hint`)}
                  steps={ROLE_STEP_KEYS[r].map((key) => t(key))}
                />
              ))}
            </Box>
          </Box>

          <TermsConsent
            checked={accepted}
            onChange={(next) => {
              setAccepted(next);
              // Đã đỏ rồi thì tắt lỗi ngay lúc người ta tick, chứ không bắt bấm
              // gửi lần nữa mới biết là đã xong.
              if (next) setConsentError(false);
            }}
            error={consentError}
            disabled={pending}
            inputRef={consentRef}
          />

          <ModernButton
            type="submit"
            buttonVariant="primary"
            size="large"
            loading={pending}
            loadingPosition="start"
            fullWidth
          >
            {pending ? t("auth.signup.creating") : t("common.signUp")}
          </ModernButton>
        </Stack>
      </Box>
    </AuthShell>
  );
}
