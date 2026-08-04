// ─── Auth split-panel copy + mascot map ──────────────────────────────────────
// One entry per auth route. `AuthShell` takes a key from here and the brand
// panel resolves the clip + i18n keys off it, so a new auth page only has to
// pass a key (and add its two strings to both catalogs).
//
// Clips are named after the route and DO NOT have to exist yet: `MascotVideo`
// falls back to the brand default loop (`DEFAULT_CLIP` = /clips/hi.webm) when a
// file 404s, so dropping `register.webm` into public/clips is the whole "add a
// mascot" workflow — no code change.

export type AuthPanelKey =
  "login" | "signup" | "onboarding" | "forgot" | "reset" | "verify" | "link";

export interface AuthPanelContent {
  /** Per-page mascot clip; missing file → MascotVideo falls back to hi.webm. */
  clip: string;
  taglineKey: string;
  descriptionKey: string;
}

export const AUTH_PANELS: Record<AuthPanelKey, AuthPanelContent> = {
  login: {
    clip: "/clips/login.webm",
    taglineKey: "auth.panel.login.tagline",
    descriptionKey: "auth.panel.login.description",
  },
  signup: {
    clip: "/clips/register.webm",
    taglineKey: "auth.panel.signup.tagline",
    descriptionKey: "auth.panel.signup.description",
  },
  onboarding: {
    clip: "/clips/role.webm",
    taglineKey: "auth.panel.onboarding.tagline",
    descriptionKey: "auth.panel.onboarding.description",
  },
  forgot: {
    clip: "/clips/forgot-password.webm",
    taglineKey: "auth.panel.forgot.tagline",
    descriptionKey: "auth.panel.forgot.description",
  },
  reset: {
    clip: "/clips/reset-password.webm",
    taglineKey: "auth.panel.reset.tagline",
    descriptionKey: "auth.panel.reset.description",
  },
  verify: {
    clip: "/clips/verify-email.webm",
    taglineKey: "auth.panel.verify.tagline",
    descriptionKey: "auth.panel.verify.description",
  },
  link: {
    clip: "/clips/link-device.webm",
    taglineKey: "auth.panel.link.tagline",
    descriptionKey: "auth.panel.link.description",
  },
};

/** Panel used when a page doesn't name one. */
export const DEFAULT_AUTH_PANEL: AuthPanelKey = "login";
