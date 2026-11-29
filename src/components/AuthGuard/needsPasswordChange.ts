import type { AuthUser } from "@/lib/auth";

/** Trang buộc đổi mật khẩu tạm. Không nằm trong PUBLIC_PATHS: vẫn cần đăng nhập. */
export const ONBOARDING_PASSWORD_PATH = "/onboarding/password";

/**
 * `true` khi phiên hiện tại được tạo bằng mật khẩu tạm do admin cấp và chưa
 * được đổi (D-474). Cờ này đã loại trừ phiên impersonate ở tầng `auth.ts`.
 */
export function needsPasswordChange(user: Pick<AuthUser, "forcePasswordChange">): boolean {
  return user.forcePasswordChange === true;
}
