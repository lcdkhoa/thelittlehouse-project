/** Lifetime of an email-verification link (Better Auth `emailVerification.expiresIn`). */
export const EMAIL_VERIFICATION_TTL_SEC = 3600;
/** Unverified, empty accounts are deleted after this many hours (cron, H4 / D-464). */
export const UNVERIFIED_TTL_HOURS = 72;
/** Số ngày hiệu lực của mật khẩu tạm do admin cấp (D-474). */
export const TEMP_PASSWORD_TTL_DAYS = 7;
