"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { DEFAULT_ROUTE, HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";

type Choice = "student" | "teacher";

/**
 * Cổng chọn vai trò cho tài khoản tạo qua OAuth (D-326). Vào được đây nghĩa là
 * `roleChosenAt` đang null.
 *
 * Cổng có đường THOÁT (đăng xuất) là bắt buộc: khoá kín một người dùng trong
 * một trang không có lối ra là hỏng, kể cả khi trang chỉ có một câu hỏi.
 */
export default function OnboardingRolePage() {
  const router = useRouter();
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const [pending, setPending] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);

  /**
   * Đăng xuất PHẢI kèm điều hướng. Chỉ gọi `signOut()` rồi đứng lại là bug đã
   * gặp thật: session bị xoá nên header đổi sang "Đăng nhập", nhưng URL vẫn là
   * /onboarding/role và trang vẫn hiện câu hỏi vai trò — không có request mới nào
   * để layout server kịp đá đi. Theo đúng khuôn `HeaderAuth.handleSignOut`:
   * chờ session xoá xong, về trang chủ, rồi `refresh()` để server component vẽ
   * lại theo trạng thái đã đăng xuất.
   */
  const handleSignOut = async () => {
    await signOut();
    router.push(HOME);
    router.refresh();
  };

  const choose = async (role: Choice) => {
    // Chốt chống double-click: hai lần bấm = hai lần đóng dấu thừa, và lần thứ
    // hai có thể chạy đua với router.push.
    if (pending !== null) return;
    setError(null);
    setPending(role);
    try {
      const res = await fetch("/api/account/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) throw new Error("save failed");
      // Điều hướng CHỈ khi đã lưu xong. Đi sớm là bị AuthGuard đá ngược về đây
      // vì mốc chưa được ghi — trông như trang bị treo.
      router.push(role === "teacher" ? "/teach" : DEFAULT_ROUTE);
    } catch {
      setError(t("auth.onboarding.failed"));
      // Trả nút về trạng thái bấm được: giữ `pending` sau khi lỗi là khoá chết
      // người dùng trong cổng, đúng thứ trang này sinh ra để tránh.
      setPending(null);
    }
  };

  return (
    <AuthShell title={t("auth.onboarding.title")} subtitle={t("auth.onboarding.subtitle")}>
      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
      <Stack spacing={2}>
        {(["student", "teacher"] as const).map((role) => (
          <ModernButton
            key={role}
            buttonVariant="secondary"
            fullWidth
            disabled={pending !== null}
            onClick={() => choose(role)}
            sx={{ py: 2, flexDirection: "column", alignItems: "flex-start", textAlign: "left" }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {pending === role ? t("auth.onboarding.saving") : t(`auth.onboarding.${role}`)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t(`auth.onboarding.${role}Hint`)}
            </Typography>
          </ModernButton>
        ))}
      </Stack>
      <Box sx={{ mt: 3, textAlign: "center" }}>
        <ModernButton buttonVariant="ghost" disabled={pending !== null} onClick={handleSignOut}>
          {t("auth.onboarding.signOut")}
        </ModernButton>
      </Box>
    </AuthShell>
  );
}
