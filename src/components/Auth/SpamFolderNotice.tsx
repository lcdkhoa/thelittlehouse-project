"use client";

import { Box, type SxProps, type Theme } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import { EMAIL_SENDER } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";

interface SpamFolderNoticeProps {
  sx?: SxProps<Theme>;
}

/**
 * SpamFolderNotice — cảnh báo email có thể bị lọc vào Spam/Thư rác, kèm cách xử lý.
 * Đặt ngay dưới dòng "đã gửi tới <email>" ở mọi màn hình gửi email: xác minh
 * (/verify-email), đặt lại mật khẩu (/forgot-password) và liên kết đăng nhập
 * (LoginForm, chế độ magic link).
 */
export default function SpamFolderNotice({ sx }: SpamFolderNoticeProps) {
  const { t } = useTranslation();

  return (
    <ModernAlert severity="warning" sx={sx}>
      <Box component="span" sx={{ display: "block", fontWeight: 600 }}>
        {t("auth.spam.title")}
      </Box>
      <Box
        component="ul"
        sx={{ m: 0, mt: 0.5, pl: 2.25, display: "flex", flexDirection: "column", gap: 0.25 }}
      >
        <li>{t("auth.spam.checkFolder")}</li>
        <li>
          {EMAIL_SENDER
            ? t("auth.spam.addSenderWith", { sender: EMAIL_SENDER })
            : t("auth.spam.addSender")}
        </li>
        <li>{t("auth.spam.wait")}</li>
      </Box>
    </ModernAlert>
  );
}
