// Segment /onboarding cố ý KHÔNG bọc <AuthGuard>: AuthGuard đá mọi người có
// roleChosenAt = null về đúng /onboarding/role, nên bọc nó ở đây là trang tự
// chuyển hướng về chính nó — vòng lặp vô hạn. Vẫn phải chặn khách vãng lai, nên
// tự kiểm session ở đây, đúng cách AuthGuard làm với người chưa đăng nhập.
import "server-only";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <>{children}</>;
}
