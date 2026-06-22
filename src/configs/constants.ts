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

// ─── Auth (PLACEHOLDER — sẽ implement sau) ────────────────────────────────────
// Khung cấu hình cho phần đăng nhập tương lai.
//   - Server: lớp uỷ quyền ở src/lib/auth.ts (requirePermission).
//   - Client: trạng thái phiên ở src/contexts/AuthContext.tsx (useAuth).
// Khi auth thật sẵn sàng: bật `enabled`, tạo các route bên dưới, và nối
// AuthProvider với nguồn phiên thực (Supabase Auth / OAuth / JWT cookie).
export const AUTH = {
  /** Cờ tổng: true → UI auth (nút đăng nhập, route được bảo vệ) kích hoạt. */
  enabled: false,
  /** Các route liên quan auth (chưa tồn tại — placeholder). */
  routes: {
    signIn: "/login",
    signOut: "/logout",
    account: "/account",
  },
  /** Tên cookie phiên dự kiến. */
  sessionCookie: "lh_session",
} as const;
