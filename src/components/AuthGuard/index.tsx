// ─── AuthGuard — server-side route protection ────────────────────────────────
// Authoritative gate for protected segments: it validates the Better Auth
// session on the server (not just a cookie), so a guarded page never renders or
// ships data to a signed-out visitor. Wrap a route's layout with it.
//
//   <AuthGuard>                      → any signed-in user
//   <AuthGuard roles={["teacher","admin"]}>  → role-restricted
//
// The middleware (src/proxy.ts) does a fast optimistic redirect for requests
// with no session cookie; this is the backstop that also catches expired/forged
// cookies and enforces roles. Keep both.
import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser, type Role } from "@/lib/auth";
import { needsPasswordChange, ONBOARDING_PASSWORD_PATH } from "./needsPasswordChange";
import { needsRoleChoice, ONBOARDING_ROLE_PATH } from "./needsRoleChoice";
import SessionSentinel from "./SessionSentinel";

interface AuthGuardProps {
  children: React.ReactNode;
  /** Allowed roles. Omit to allow any authenticated user. */
  roles?: Role[];
  /** Where to send a signed-out visitor (a `?next=` is appended). */
  signInPath?: string;
  /** Where to send a signed-in user who lacks the required role. */
  noAccessPath?: string;
  /** Cho phép khách (chưa đăng nhập) đi qua: render children trực tiếp không redirect (D-443). */
  allowAnonymous?: boolean;
}

export default async function AuthGuard({
  children,
  roles,
  signInPath = "/login",
  noAccessPath = "/courses",
  allowAnonymous = false,
}: AuthGuardProps) {
  const user = await getCurrentUser();

  if (!user) {
    if (allowAnonymous) {
      return <>{children}</>;
    }
    const path = (await headers()).get("x-pathname");
    const next = path ? `?next=${encodeURIComponent(path)}` : "";
    redirect(`${signInPath}${next}`);
  }

  // Cổng buộc đổi mật khẩu tạm (D-474). Đặt TRƯỚC `needsRoleChoice`: nếu
  // ngược lại, user chưa chọn vai sẽ vào `/onboarding/role` trước khi thay mật
  // khẩu admin biết.
  if (needsPasswordChange(user)) {
    const path = (await headers()).get("x-pathname");
    const next = path ? `?next=${encodeURIComponent(path)}` : "";
    redirect(`${ONBOARDING_PASSWORD_PATH}${next}`);
  }

  // Cổng chọn vai trò (D-326). Đặt TRƯỚC khối `roles` có chủ đích: một tài khoản
  // OAuth luôn mang role="student" mặc định, nên nếu để sau, giáo viên đăng ký
  // bằng Google vào /teach sẽ bị đá về /courses bởi khối roles và KHÔNG BAO GIỜ
  // tới được màn hỏi vai trò — đúng cái bế tắc cổng này sinh ra để gỡ.
  if (needsRoleChoice(user)) {
    // Mang theo đường đang đứng: một tài khoản OAuth mới có thể bị đá qua đây từ
    // GIỮA một link chia sẻ, và nếu cổng không biết đích thì sau khi chọn vai trò
    // họ rơi về /courses (lỗi 2026-08-16). `x-pathname` do proxy.ts đặt và CÓ
    // kèm query, nên `?share=` đi theo.
    const path = (await headers()).get("x-pathname");
    const next = path ? `?next=${encodeURIComponent(path)}` : "";
    redirect(`${ONBOARDING_ROLE_PATH}${next}`);
  }

  if (roles && !roles.includes(user.role)) {
    redirect(noAccessPath);
  }

  // Kiểm ở trên chỉ chạy lúc server render. `SessionSentinel` là vế client: nếu
  // session mất đi khi người dùng ĐANG đứng trên trang (đăng xuất ở tab khác,
  // hết hạn, bị đuổi bởi trần thiết bị) thì nó đá về /login thay vì để họ ngồi
  // lại trên một trang lẽ ra phải đăng nhập.
  return (
    <>
      <SessionSentinel />
      {children}
    </>
  );
}
