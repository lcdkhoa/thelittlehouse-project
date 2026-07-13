import { getBrand } from "@/brands/registry";

/** Route gốc — dùng cho logo (Header). */
export const HOME = "/";

/** Route mặc định của app (danh sách khoá học). */
export const DEFAULT_ROUTE = "/courses";

/** Tên & tiêu đề site của brand MẶC ĐỊNH (document.title fallback, OG, …).
 *  Bề mặt nào render theo brand của request thì đọc qua `useBrand()` /
 *  `getRequestBrand()` (D-154) thay vì hai hằng số này. */
export const SITE_NAME = getBrand().siteName;
export const SITE_TITLE = getBrand().siteTitle;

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

/** Địa chỉ người gửi email, chỉ để HIỂN THỊ trong gợi ý "thêm vào danh bạ" ở các
 *  trang auth (SpamFolderNotice). Việc gửi thật vẫn đọc `EMAIL_FROM` phía server
 *  (src/lib/email/providers/*). Bỏ trống ⇒ gợi ý sẽ không nêu địa chỉ. */
export const EMAIL_SENDER = process.env.NEXT_PUBLIC_EMAIL_FROM ?? "";
