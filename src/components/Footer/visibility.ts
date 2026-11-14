// ─── Chân trang: hiện ở đâu (D-390) ─────────────────────────────────────────
// Cùng khuôn với `src/components/Header/visibility.ts`: một vị ngữ duy nhất, để
// app shell và chính chân trang không bao giờ lệch nhau.

// Trang học bài của học sinh. Owner chốt 2026-08-15: chân trang KHÔNG được xuất
// hiện ở đây. Đây là bề mặt tập trung — người học đang xem video, làm bài, và
// `PlayerShell` tự quản chiều cao + rãnh cuộn của nó; nhét một khối liên kết
// marketing vào cuối là mời người ta rời bài giữa chừng.
// Vị ngữ dùng chung với header + app shell (D-392) — xem `src/lib/player-route.ts`.
import { isPlayerRoute } from "@/lib/player-route";

/**
 * Các trang dùng `AuthShell` — khung chia đôi, cao đúng một màn hình theo thiết
 * kế. Thêm chân trang là làm trang dài ra và phá đúng thứ khung đó dựng nên.
 * Danh sách trùng với `AUTH_SHELL_ROUTES` bên header và cùng lý do.
 */
const AUTH_SHELL_ROUTES = [
  "/login",
  "/signup",
  "/onboarding",
  "/forgot-password",
  "/reset-password",
  "/verify-email",
  "/link-device",
];

/**
 * Khu vực có khung rail riêng (TeachShell, AdminShell — đợt 1 & 5c "Lề vở", D-433).
 * So khớp theo TIỀN TỐ có ranh giới `/` để `/teaching`, `/adminx` không bị ẩn theo.
 */
const DEDICATED_SHELL_ROUTES = ["/teach", "/admin"];

/**
 * Chân trang hiện ở MỌI route trừ:
 *  - "/"                     → landing tự dựng chân trang của nó (không nhân đôi).
 *  - "/teaching", "/learning"→ landing hai làn tự dựng chân trang (D-444).
 *  - "/courses/<slug>/learn" → trang học bài, xem `PLAYER_ROUTE`.
 *  - các route AuthShell     → khung chia đôi full-viewport.
 *  - "/teach/**", "/admin/**"→ khung TeachShell / AdminShell có rail riêng cao hết màn hình.
 */
export function isFooterHidden(pathname: string): boolean {
  if (pathname === "/" || pathname === "/teaching" || pathname === "/learning") return true;
  if (isPlayerRoute(pathname)) return true;
  if (
    DEDICATED_SHELL_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))
  ) {
    return true;
  }
  // So khớp theo TIỀN TỐ có ranh giới, không phải `startsWith` trần: "/loginx"
  // là một route khác và phải giữ chân trang của nó.
  return AUTH_SHELL_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}
