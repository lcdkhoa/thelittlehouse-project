// ─── Global header visibility + sizing ──────────────────────────────────────
// Shared by the header itself and by the app shell (so the content scroll area
// reserves the right top padding). Keeping the predicate in one place avoids the
// header and the layout drifting apart.

// The course-player predicate is shared with the footer + the app shell (D-392).
import { isPlayerRoute } from "@/lib/player-route";

/** Height of the transparent overlay header, in px. */
export const HEADER_HEIGHT = 64;

/**
 * Auth routes rendered by the split-panel `AuthShell`. They are full-viewport by
 * design, and the shell carries its own home logo + language toggle — so the
 * global bar is hidden rather than stacked on top of the branded panel.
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
 * Khu vực có khung riêng (TeachShell, LearnShell — đợt 1 "Lề vở", D-433).
 * So khớp theo TIỀN TỐ có ranh giới `/` để `/teaching`, `/my-learningx` không bị ẩn theo.
 */
const DEDICATED_SHELL_ROUTES = ["/teach", "/my-learning", "/admin"];

/**
 * The global header is a transparent overlay shown on every route EXCEPT:
 *  - "/"                            → the signed-out Landing carries its own top bar.
 *  - "/teaching", "/learning"       → landing routes carry their own top bar (D-444).
 *  - "/courses/<slug>/learn"        → the course player (PlayerShell) carries its own chrome.
 *  - the auth routes above          → the AuthShell split panel is full-viewport chrome.
 *  - the dedicated shell routes     → TeachShell / LearnShell carry their own header/rail.
 * The course list ("/courses") and the public course overview
 * ("/courses/<slug>") both show the global header (+ breadcrumb).
 */
export function isHeaderHidden(pathname: string): boolean {
  if (pathname === "/" || pathname === "/teaching" || pathname === "/learning") return true;
  if (isPlayerRoute(pathname)) return true;
  if (
    DEDICATED_SHELL_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))
  ) {
    return true;
  }
  // Prefix match (not equality): /onboarding/role is a child route, and the
  // others may gain children later. Guard the boundary so a future "/loginx"
  // doesn't silently lose its header.
  return AUTH_SHELL_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}
