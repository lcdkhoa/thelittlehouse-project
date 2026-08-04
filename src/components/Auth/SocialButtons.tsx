"use client";

import { Box, Divider, Typography } from "@mui/material";
import { useState } from "react";
import { ONBOARDING_ROLE_PATH } from "@/components/AuthGuard/needsRoleChoice";
import ModernButton from "@/components/ModernButton";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

/**
 * Nút đăng nhập Google. Chỉ render khi `NEXT_PUBLIC_AUTH_GOOGLE === "true"`,
 * cờ này phải khớp với credentials phía server ở src/lib/auth-server.ts.
 *
 * Microsoft đã bị gỡ hẳn theo quyết định của owner (D-326) — đừng thêm lại
 * "cho đủ bộ".
 *
 * Ba URL, ba đường khác nhau, đừng gộp:
 * - `callbackURL`        — người dùng CŨ đăng nhập lại.
 * - `newUserCallbackURL` — người dùng MỚI (better-auth callback.mjs:172 chọn nó
 *   khi `result.isRegister`). Đây là đường vào cổng chọn vai trò.
 * - `errorCallbackURL`   — thất bại; better-auth gắn `?error=<code>` vào
 *   (oauth2/errors.mjs). Trỏ về /login để LoginForm dịch mã đó ra tiếng người.
 */
/** Google's four-color "G". Fixed brand colors on purpose — Google's brand
 *  guidelines forbid recoloring the mark, so this is the one spot in the app
 *  that legitimately hardcodes hex values. */
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden focusable="false">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

export default function SocialButtons({ disabled, label }: { disabled?: boolean; label?: string }) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);

  if (process.env.NEXT_PUBLIC_AUTH_GOOGLE !== "true") return null;

  const handle = async () => {
    setPending(true);
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL: DEFAULT_ROUTE,
        newUserCallbackURL: ONBOARDING_ROLE_PATH,
        errorCallbackURL: "/login",
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <Box>
      <ModernButton
        buttonVariant="secondary"
        fullWidth
        disabled={disabled || pending}
        onClick={handle}
        startIcon={<GoogleMark />}
        sx={{
          color: "text.primary",
          borderColor: "divider",
          backgroundColor: "background.paper",
          py: 1.25,
          // Hover must not resolve to the page ground — on the linen auth shell
          // that reads as the button vanishing.
          "&:hover": { borderColor: "text.disabled", backgroundColor: "action.hover" },
        }}
      >
        {pending ? t("auth.social.redirecting") : t("auth.social.continueGoogle")}
      </ModernButton>
      <Divider sx={{ my: 2.5 }}>
        <Typography variant="caption" color="text.secondary">
          {label ?? t("auth.social.or")}
        </Typography>
      </Divider>
    </Box>
  );
}
