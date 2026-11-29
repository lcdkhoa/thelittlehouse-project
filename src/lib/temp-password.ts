import { TEMP_PASSWORD_TTL_DAYS } from "@/configs/auth-ttl";
import { LOGIN_PATHS } from "./login-events";

export type TempPasswordDecision = "allow" | "flag" | "expired";

/**
 * Đường tạo phiên có xác thực bằng mật khẩu (D-474):
 * - `EMAIL_PASSWORD` (`/sign-in/email`)
 * - `EMAIL_VERIFICATION` (`/verify-email` — D-466 buộc nhập mật khẩu ở
 *   `/api/account/verify-email` trước khi gọi `auth.api.verifyEmail`, và
 *   `autoSignInAfterVerification: true` tạo phiên trên path này tại
 *   `node_modules/better-auth/dist/api/routes/email-verification.mjs:218,253,300`).
 * Magic link, Google OAuth, device-link không đi qua hai đường này ⇒ bỏ qua.
 */
export function isPasswordSessionPath(path: string | undefined): boolean {
  return path === LOGIN_PATHS.EMAIL_PASSWORD || path === LOGIN_PATHS.EMAIL_VERIFICATION;
}

/**
 * Quyết định xử lý phiên lúc tạo session khi user có thể đang mang mật khẩu tạm (D-474).
 * Chỉ áp cho phiên tạo từ đường xác thực mật khẩu (`isPasswordSessionPath`); bỏ qua
 * Google / magic link / device-link, phiên impersonate, và tài khoản demo.
 */
export function decideTempPasswordSession(input: {
  path: string | undefined;
  impersonatedBy: string | null | undefined;
  user: { mustChangePassword: boolean; tempPasswordExpiresAt: Date | null; isDemo: boolean } | null;
  now: Date;
}): TempPasswordDecision {
  if (!isPasswordSessionPath(input.path)) return "allow";
  if (input.impersonatedBy) return "allow";
  if (!input.user || input.user.isDemo || !input.user.mustChangePassword) return "allow";
  if (input.user.tempPasswordExpiresAt && input.user.tempPasswordExpiresAt <= input.now) {
    return "expired";
  }
  return "flag";
}

/** Tính mốc hết hạn mật khẩu tạm (`now + TEMP_PASSWORD_TTL_DAYS` ngày, D-474). */
export function tempPasswordExpiry(now: Date): Date {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  return new Date(now.getTime() + TEMP_PASSWORD_TTL_DAYS * MS_PER_DAY);
}
