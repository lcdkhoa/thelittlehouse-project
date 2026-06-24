/** Route gốc — dùng cho logo (Header). */
export const HOME = "/";

/** Route mặc định của app (danh sách khoá học). */
export const DEFAULT_ROUTE = "/courses";

/** Tên & tiêu đề site (document.title fallback, OG, …). */
export const SITE_NAME = "The Little House";
export const SITE_TITLE = "The Little House | Online Education Platform";

// ─── Auth (Better Auth) ───────────────────────────────────────────────────────
//   - Server: lớp uỷ quyền ở src/lib/auth.ts (requirePermission) + instance ở
//     src/lib/auth-server.ts.
//   - Client: phiên ở src/contexts/AuthContext.tsx (useAuth) qua auth-client.ts.
export const AUTH = {
  enabled: true,
  routes: {
    signIn: "/login",
    signUp: "/signup",
    account: "/account",
    verify: "/verify-email",
  },
} as const;

export const SIGNUP_ROLES = ["student", "teacher"] as const;
