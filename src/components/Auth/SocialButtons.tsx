"use client";

import { Box, Divider, Typography } from "@mui/material";
import { useState } from "react";
import { ONBOARDING_ROLE_PATH } from "@/components/AuthGuard/needsRoleChoice";
import { GoogleIcon } from "@/components/icons/brands";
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
export default function SocialButtons({
  disabled,
  label,
  beforeStart,
  consentNotice = false,
}: {
  disabled?: boolean;
  label?: string;
  /**
   * Hiện dòng nhắc "tiếp tục nghĩa là bạn đồng ý với Điều khoản…" dưới nút
   * (D-389). Trang /login bật nó: đăng nhập Google bằng một tài khoản Google
   * chưa từng dùng ở đây sẽ **tạo tài khoản mới**, nên đường đó cũng phải cho
   * người ta thấy điều khoản. Trang /signup KHÔNG bật — ở đó đã có ô tick, và
   * hai câu nói cùng một việc cạnh nhau chỉ làm loãng.
   */
  consentNotice?: boolean;
  /**
   * Cổng chạy TRƯỚC khi chuyển hướng sang Google (D-389). Trả `false` ⇒ không đi
   * đâu cả, và bên gọi tự lo hiện lỗi. Trang /signup dùng nó để bắt tick điều
   * khoản: nếu không có cổng này thì nút Google là đường vòng qua ô tick — tạo
   * được tài khoản mà chưa từng đồng ý gì.
   *
   * CỐ Ý không phải `disabled`: nút bị mờ không nói cho người ta biết vì sao
   * (D-317→324 — disable giấu mất chỗ sai). Nút vẫn bấm được, bấm thì thấy lỗi.
   * Trang /login không truyền prop này, nên đường đăng nhập của người dùng cũ
   * không đổi.
   */
  beforeStart?: () => boolean;
}) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);

  if (process.env.NEXT_PUBLIC_AUTH_GOOGLE !== "true") return null;

  const handle = async () => {
    if (beforeStart && !beforeStart()) return;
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
        disabled={disabled}
        loading={pending}
        loadingPosition="start"
        onClick={handle}
        startIcon={<GoogleIcon />}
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
      {consentNotice ? (
        <Typography
          variant="caption"
          component="p"
          sx={{ mt: 1.25, color: "text.secondary", textAlign: "center" }}
        >
          {t("auth.social.continueConsent")}
        </Typography>
      ) : null}
      <Divider sx={{ my: 2.5 }}>
        <Typography variant="caption" color="text.secondary">
          {label ?? t("auth.social.or")}
        </Typography>
      </Divider>
    </Box>
  );
}
