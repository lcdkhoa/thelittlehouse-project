// Segment /onboarding cố ý KHÔNG bọc <AuthGuard>: AuthGuard đá mọi người có
// roleChosenAt = null về đúng /onboarding/role, nên bọc nó ở đây là trang tự
// chuyển hướng về chính nó — vòng lặp vô hạn. Vẫn phải chặn khách vãng lai, nên
// tự kiểm session ở đây, đúng cách AuthGuard làm với người chưa đăng nhập.
import "server-only";

import { redirect } from "next/navigation";
import SessionSentinel from "@/components/AuthGuard/SessionSentinel";
import { getCurrentUser } from "@/lib/auth";

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // Vẫn cần vế client như mọi segment có AuthGuard: session mất khi đang đứng ở
  // đây (đăng xuất ở tab khác, hết hạn) thì phải về /login, không ngồi lại nhìn
  // câu hỏi vai trò của một tài khoản đã đăng xuất. Nút "Đăng xuất" của trang tự
  // điều hướng về trang chủ và được `signout-intent` bảo vệ khỏi giành đường.
  return (
    <>
      <SessionSentinel />
      {children}
    </>
  );
}
