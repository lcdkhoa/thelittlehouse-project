"use client";

import { Box, Stack } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useEffect, useRef, useState } from "react";
import { useOnboardingNeedsConsent } from "@/app/onboarding/OnboardingConsentContext";
import AuthShell from "@/components/Auth/AuthShell";
import RoleChoiceCard, { ROLE_STEP_KEYS } from "@/components/Auth/RoleChoiceCard";
import TermsConsent from "@/components/Auth/TermsConsent";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { HOME } from "@/configs/constants";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { readApiError } from "@/lib/api-fetch";
import { homeFor } from "@/lib/home-for";
import { readNextParam, safeNextPath } from "@/lib/safe-next";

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
  // R-04 / D-464: consent chỉ hỏi khi tài khoản CHƯA từng chấp nhận điều khoản
  // VÀ chưa chọn vai trò — layout server tính rồi truyền xuống qua context.
  const needsConsent = useOnboardingNeedsConsent();
  const [accepted, setAccepted] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const consentRef = useRef<HTMLInputElement>(null);

  /**
   * Focus phải chạy SAU lần render đã mở khoá ô tick. Gọi `focus()` ngay trong
   * cùng tick với `setPending(null)` là no-op: ô tick vẫn còn `disabled`.
   */
  useEffect(() => {
    if (focusTick === 0) return;
    const input = consentRef.current;
    if (!input) return;
    input.focus();
    // `scrollIntoView` vắng ở jsdom và ở trình duyệt cũ — gọi có điều kiện.
    input.scrollIntoView?.({ block: "nearest" });
  }, [focusTick]);

  /**
   * Đăng xuất PHẢI kèm điều hướng. Chỉ gọi `signOut()` rồi đứng lại là bug đã
   * gặp thật: session bị xoá nên header đổi sang "Đăng nhập", nhưng URL vẫn là
   * /onboarding/role và trang vẫn hiện câu hỏi vai trò — không có request mới nào
   * để layout server kịp đá đi. Theo đúng khuôn `HeaderAuth.handleSignOut`:
   * chờ session xoá xong, về trang chủ, rồi `refresh()` để server component vẽ
   * lại theo trạng thái đã đăng xuất.
   */
  const [signingOut, setSigningOut] = useState(false);
  const handleSignOut = async () => {
    // Deliberately never reset: the redirect below unmounts this page, so
    // clearing the flag in a `finally` would only flash the button back to life
    // mid-navigation (the D8 shape).
    setSigningOut(true);
    await signOut();
    router.push(HOME);
    router.refresh();
  };

  /**
   * R-04 / D-464: chưa tick thì KHÔNG gọi API — tô đỏ ô tick, đưa con trỏ về
   * đó (D-317), và để thẻ vai trò vẫn bấm được: không disable nút.
   */
  const flagConsent = () => {
    setConsentError(true);
    setFocusTick((n) => n + 1);
  };

  const choose = async (role: Choice) => {
    // Chốt chống double-click: hai lần bấm = hai lần đóng dấu thừa, và lần thứ
    // hai có thể chạy đua với router.push.
    if (pending !== null) return;
    // R-04 / D-464: consent là điều kiện THẬT của lần ghi đầu tiên — chặn ngay
    // tại client để người dùng thấy ô tick đỏ tức thì, không chờ một vòng mạng.
    if (needsConsent && !accepted) {
      flagConsent();
      return;
    }
    setError(null);
    setPending(role);
    try {
      const res = await fetch("/api/account/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(needsConsent ? { role, acceptTerms: true } : { role }),
      });
      if (!res.ok) {
        // R-04 / D-464: server là nguồn sự thật — 400 TERMS_NOT_ACCEPTED phải
        // tô đỏ ô tick, không phải banner "không lưu được": người dùng bấm đúng.
        const parsed = await readApiError(res);
        if (res.status === 400 && parsed.error === "TERMS_NOT_ACCEPTED") {
          setPending(null);
          flagConsent();
          return;
        }
        throw new Error("save failed");
      }
      // Đích thật do `SocialButtons` gửi kèm khi tạo tài khoản mới bằng Google
      // (`newUserCallbackURL`), hoặc do `AuthGuard` gắn khi đá một tài khoản
      // OAuth đang đứng giữa chừng qua đây. Không đọc nó thì người nhận link
      // chia sẻ vừa đăng ký xong bị thả về /courses — lỗi 2026-08-16.
      //
      // CỐ Ý chỉ áp cho "học viên": người vừa tự khai là giáo viên đang dựng chỗ
      // soạn bài, còn `/learn?share=` là bề mặt của người học (D-433).
      const next = safeNextPath(readNextParam(window.location.search));
      // Điều hướng CHỈ khi đã lưu xong. Đi sớm là bị AuthGuard đá ngược về đây
      // vì mốc chưa được ghi — trông như trang bị treo.
      router.push(role === "teacher" ? "/teach" : (next ?? homeFor(role)));
    } catch {
      setError(t("auth.onboarding.failed"));
      // Trả nút về trạng thái bấm được: giữ `pending` sau khi lỗi là khoá chết
      // người dùng trong cổng, đúng thứ trang này sinh ra để tránh.
      setPending(null);
    }
  };

  return (
    <AuthShell
      panel="onboarding"
      title={t("auth.onboarding.title")}
      subtitle={t("auth.onboarding.subtitle")}
    >
      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
      {needsConsent ? (
        <Box sx={{ mb: 2 }}>
          <TermsConsent
            checked={accepted}
            onChange={(value) => {
              setAccepted(value);
              if (value) setConsentError(false);
            }}
            error={consentError}
            inputRef={consentRef}
            disabled={pending !== null}
          />
        </Box>
      ) : null}
      <Stack spacing={1.75}>
        {(["student", "teacher"] as const).map((role) => (
          <RoleChoiceCard
            key={role}
            role={role}
            size="lg"
            disabled={pending !== null}
            onSelect={choose}
            // Chữ "Đang lưu…" thay CHỖ TIÊU ĐỀ của đúng thẻ đang gửi, không phải
            // của cả hai — người dùng phải thấy mình vừa bấm cái nào.
            title={pending === role ? t("auth.onboarding.saving") : t(`auth.onboarding.${role}`)}
            description={t(`auth.onboarding.${role}Hint`)}
            steps={ROLE_STEP_KEYS[role].map((key) => t(key))}
          />
        ))}
      </Stack>
      <Box sx={{ mt: 3, textAlign: "center" }}>
        <ModernButton
          buttonVariant="ghost"
          disabled={pending !== null}
          loading={signingOut}
          onClick={handleSignOut}
        >
          {t("auth.onboarding.signOut")}
        </ModernButton>
      </Box>
    </AuthShell>
  );
}
