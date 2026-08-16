"use client";

import { Box, Divider, Typography } from "@mui/material";
import { useState } from "react";
import { ONBOARDING_ROLE_PATH } from "@/components/AuthGuard/needsRoleChoice";
import { GoogleIcon } from "@/components/icons/brands";
import ModernButton from "@/components/ModernButton";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";
import { authCallbackNext, readNextParam } from "@/lib/safe-next";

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
 *
 * Cả `callbackURL` lẫn `newUserCallbackURL` đều mang `?next=` (sửa 2026-08-16).
 * Trước đó cả hai là hằng số, nên người nhận link chia sẻ đăng nhập bằng Google
 * xong bị thả về /courses và không hiểu chuyện gì vừa xảy ra — trong khi đường
 * mật khẩu ngay bên dưới thì vẫn tôn trọng `next`.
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
    // `?next=` do cổng auth đặt (GuestGate → /login?next=…, AuthGuard, proxy.ts).
    // Đọc tại thời điểm BẤM chứ không lúc render — URL có thể vừa đổi.
    // `authCallbackNext` LUÔN trả một chuỗi hợp lệ: better-auth ném FORBIDDEN
    // INVALID_CALLBACK_URL nếu chuỗi không lọt regex của nó, và lúc đó nút này
    // chết hẳn chứ không chỉ đi sai chỗ.
    const next = authCallbackNext(
      /* v8 ignore next -- handler chỉ chạy sau một cú bấm trong trình duyệt */
      typeof window === "undefined" ? null : readNextParam(window.location.search),
    );
    // Người dùng MỚI phải qua cổng chọn vai trò trước, nên đích thật đi kèm để
    // trang cổng tự chuyển tiếp (xem /onboarding/role).
    const newUserTarget =
      next === DEFAULT_ROUTE
        ? ONBOARDING_ROLE_PATH
        : `${ONBOARDING_ROLE_PATH}?next=${encodeURIComponent(next)}`;
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL: next,
        newUserCallbackURL: newUserTarget,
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
