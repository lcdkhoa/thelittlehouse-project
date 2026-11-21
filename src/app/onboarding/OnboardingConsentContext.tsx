"use client";

// ─── Consent tại cổng chọn vai trò (R-04 / D-464) ───────────────────────────
// Tài khoản tạo bằng Google có `termsAcceptedAt` null. Cổng /onboarding/role là
// chỗ DUY NHẤT họ dừng lại trước khi vào sản phẩm — nên consent phải thu ở đây.
// Quyết định "có hỏi hay không" nằm ở layout server, nơi đã có user và DB;
// trang bên dưới chỉ đọc lại qua context, không tự đoán.
//
// Cố ý KHÔNG export context: mở nó ra là mời người ta đọc thẳng giá trị và bỏ
// qua provider — hai nguồn sự thật cho cùng một câu hỏi.
import { createContext, useContext, useMemo } from "react";

type OnboardingConsent = { needsConsent: boolean };

const OnboardingConsentContext = createContext<OnboardingConsent>({ needsConsent: false });

export function OnboardingConsentProvider({
  needsConsent,
  children,
}: {
  needsConsent: boolean;
  children: React.ReactNode;
}) {
  // `useMemo`: value mới mỗi lần layout vẽ lại sẽ làm mọi trang con re-render.
  const value = useMemo(() => ({ needsConsent }), [needsConsent]);
  return (
    <OnboardingConsentContext.Provider value={value}>{children}</OnboardingConsentContext.Provider>
  );
}

export function useOnboardingNeedsConsent(): boolean {
  return useContext(OnboardingConsentContext).needsConsent;
}
