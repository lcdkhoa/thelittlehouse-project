// ─── Cấu hình tĩnh toàn site ──────────────────────────────────────────────────
// App chỉ có MỘT module (Learning) nên không còn khái niệm "sections"/nav menu.
// `/` redirect sang /learning (xem src/app/page.tsx).

/** Route gốc — dùng cho logo (Header). */
export const HOME = "/";

/** Route mặc định của app (module Learning). */
export const DEFAULT_ROUTE = "/learning";

/** Tên & tiêu đề site (document.title fallback, OG, …). */
export const SITE_NAME = "Littlehouse";
export const SITE_TITLE = "Littlehouse — Learning";

// ─── Auth (Better Auth) ───────────────────────────────────────────────────────
//   - Server: lớp uỷ quyền ở src/lib/auth.ts (requirePermission) + instance ở
//     src/lib/auth-server.ts.
//   - Client: phiên ở src/contexts/AuthContext.tsx (useAuth) qua auth-client.ts.
export const AUTH = {
  /** Cờ tổng: true → UI auth (nút đăng nhập, route được bảo vệ) kích hoạt. */
  enabled: true,
  /** Các route UI cho auth. */
  routes: {
    signIn: "/login",
    signUp: "/signup",
    account: "/account",
    verify: "/verify-email",
  },
} as const;

/** Vai trò chọn được khi đăng ký (admin không tự gán). */
export const SIGNUP_ROLES = ["student", "teacher"] as const;
