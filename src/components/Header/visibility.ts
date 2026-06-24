// ─── Global header visibility + sizing ──────────────────────────────────────
// Shared by the header itself and by the app shell (so the content scroll area
// reserves the right top padding). Keeping the predicate in one place avoids the
// header and the layout drifting apart.

/** Height of the transparent overlay header, in px. */
export const HEADER_HEIGHT = 64;

/**
 * The global header is a transparent overlay shown on every route EXCEPT:
 *  - "/"            → the signed-out Landing carries its own top bar.
 *  - "/courses/<x>" → the course player (PlayerShell) carries its own chrome.
 * The bare "/courses" list still shows the global header.
 */
export function isHeaderHidden(pathname: string): boolean {
  return pathname === "/" || pathname.startsWith("/courses/");
}
