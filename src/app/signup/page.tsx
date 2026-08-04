"use client";

import {
  Box,
  Button,
  FormControlLabel,
  Link as MuiLink,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from "@mui/material";
import { useBrand } from "@/brands/BrandContext";
import ModernTextField from "@/components/ModernTextField";
import ModernAlert from "@/components/ModernAlert";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import SocialButtons from "@/components/Auth/SocialButtons";
import { AUTH, DEFAULT_ROUTE } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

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

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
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
        callbackURL: DEFAULT_ROUTE,
      } as Parameters<typeof authClient.signUp.email>[0]);
      if (error) throw new Error(error.message ?? t("auth.signup.signUpFailed"));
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
      title={t("auth.signup.title")}
      subtitle={t("auth.signup.subtitle")}
      footer={
        <>
          {t("auth.signup.haveAccount")}{" "}
          <MuiLink component={Link} href={AUTH.routes.signIn}>
            {t("common.signIn")}
          </MuiLink>
        </>
      }
    >
      {/* Cùng điều kiện với LoginForm.tsx:120. Trước D-326 trang này render vô
          điều kiện, nên brand nào tắt socialLogin (Học Vui Online — redirect URI
          chưa đăng ký cho domain của họ) vẫn hiện nút Google ở trang ĐĂNG KÝ mà
          trang ĐĂNG NHẬP thì không; bấm vào là redirect_uri_mismatch. */}
      {flags.socialLogin ? <SocialButtons disabled={pending} /> : null}
      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
      <Box component="form" onSubmit={submit}>
        <Stack spacing={2}>
          <ModernTextField
            label={t("common.name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoComplete="name"
            fullWidth
          />
          <ModernTextField
            label={t("common.email")}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            fullWidth
          />
          <ModernTextField
            label={t("common.password")}
            kind="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
            helperText={t("auth.signup.passwordHint")}
            fullWidth
          />

          <Box>
            <Typography variant="caption" component="div" sx={{ mb: 1 }}>
              {t("auth.signup.youAre")}
            </Typography>
            <RadioGroup
              row
              value={role}
              onChange={(e) => setRole(e.target.value as SignupRole)}
              sx={{ gap: 1 }}
            >
              <FormControlLabel
                value="student"
                control={<Radio />}
                label={t("auth.signup.student")}
              />
              <FormControlLabel
                value="teacher"
                control={<Radio />}
                label={t("auth.signup.teacher")}
              />
            </RadioGroup>
          </Box>

          <Button type="submit" variant="contained" size="large" disabled={pending} fullWidth>
            {pending ? t("auth.signup.creating") : t("common.signUp")}
          </Button>
        </Stack>
      </Box>
    </AuthShell>
  );
}
