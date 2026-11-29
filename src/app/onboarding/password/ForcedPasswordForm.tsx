"use client";

import { Box, Link as MuiLink, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import ChangePasswordSection from "@/components/Auth/ChangePasswordSection";
import ModernButton from "@/components/ModernButton";
import { HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { safeNextPath } from "@/lib/safe-next";

/**
 * Form buộc đổi mật khẩu tạm ở `/onboarding/password` (D-474).
 * Dùng lại `ChangePasswordSection` (gọi `POST /api/account/password`), kèm
 * đường thoát rõ ràng: liên kết Quên mật khẩu và nút Đăng xuất qua `useAuth`.
 */
export default function ForcedPasswordForm({ next }: { next?: string | null }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const [signingOut, setSigningOut] = useState(false);

  const safeTarget = safeNextPath(next) ?? HOME;

  const handleChanged = () => {
    router.replace(safeTarget);
    router.refresh();
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    await signOut();
    router.push(HOME);
    router.refresh();
  };

  return (
    <AuthShell panel="onboarding" title={t("onboarding.password.title")}>
      <Stack spacing={2.5}>
        <ChangePasswordSection
          description={t("onboarding.password.intro")}
          onChanged={handleChanged}
        />

        <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center" }}>
          {t("onboarding.password.noTempPassword")}{" "}
          <MuiLink component={Link} href="/forgot-password">
            {t("onboarding.password.forgotLink")}
          </MuiLink>
          .
        </Typography>

        <Box sx={{ textAlign: "center" }}>
          <ModernButton buttonVariant="ghost" loading={signingOut} onClick={handleSignOut}>
            {t("onboarding.password.signOut")}
          </ModernButton>
        </Box>
      </Stack>
    </AuthShell>
  );
}
