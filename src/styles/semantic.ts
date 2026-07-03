// ─── Tier 2 — SEMANTIC tokens ────────────────────────────────────────────────
// Assigns MEANING to the tier-1 primitives (brand.config.ts): surfaces, text,
// actions, borders, feedback — one map per color scheme. `theme.ts` projects
// these onto the MUI palette, and `semanticCssVars()` additionally exposes the
// core roles as `--lh-*` CSS variables (the hook for scoped runtime theming,
// e.g. teacher per-course accents — D-125 §12).
//
// Components must read from here (via `theme.palette.*` or `var(--lh-*)`) —
// never from raw hex, never from tier-1 ramps directly.
// ─────────────────────────────────────────────────────────────────────────────

import { ramps } from "./brand.config";

const { primary, accent, premium, neutral, success, error, info } = ramps;

export const semantic = {
  light: {
    primary: {
      main: primary[600],
      light: primary[400],
      dark: primary[700],
      contrastText: "#FFFFFF",
    },
    secondary: {
      // Accent — warm highlight. Needs dark text for contrast at this hue.
      main: accent[500],
      light: accent[300],
      dark: accent[600],
      contrastText: "#2A1400",
    },
    success: {
      main: success[500],
      light: success[300],
      dark: success[600],
      contrastText: "#FFFFFF",
    },
    warning: {
      main: premium[500],
      light: premium[300],
      dark: premium[700],
      contrastText: "#2A1400",
    },
    error: {
      main: error[500],
      light: error[300],
      dark: error[700],
      contrastText: "#FFFFFF",
    },
    info: {
      main: info[500],
      light: info[300],
      dark: info[700],
      contrastText: "#FFFFFF",
    },
    background: {
      default: neutral[50], // page
      paper: neutral[0], // cards
      body: neutral[100], // subtle raised surface
      header: "rgba(247,248,252,0.80)", // glassy chrome
      footer: neutral[100],
    },
    text: {
      primary: "#1B1D33", // ink
      secondary: neutral[600],
      disabled: neutral[400],
    },
    divider: neutral[200],
    action: {
      hover: "rgba(79,70,229,0.06)",
      selected: "rgba(79,70,229,0.10)",
      focus: "rgba(79,70,229,0.18)",
    },
    table: {
      headerBg: accent[50],
      headerText: accent[800],
      rowBg: neutral[0],
    },
  },

  dark: {
    primary: {
      main: "#8B8FF7", // brighter primary for dark surfaces
      light: "#ADB0FA",
      dark: primary[500],
      contrastText: neutral[950],
    },
    secondary: {
      main: "#FFA968",
      light: "#FFC79A",
      dark: accent[500],
      contrastText: "#2A1400",
    },
    success: {
      main: "#3FD9B0",
      light: "#7FE9CE",
      dark: success[500],
      contrastText: neutral[950],
    },
    warning: {
      main: premium[300],
      light: "#FFD98A",
      dark: premium[500],
      contrastText: "#2A1400",
    },
    error: {
      main: "#FF8A8F",
      light: "#FFB3B6",
      dark: error[500],
      contrastText: neutral[950],
    },
    info: {
      main: "#6FA8FF",
      light: "#9CC4FF",
      dark: info[500],
      contrastText: neutral[950],
    },
    background: {
      default: neutral[950], // page
      paper: neutral[900],
      body: "#21243C",
      header: "rgba(15,16,32,0.80)",
      footer: neutral[900],
    },
    text: {
      primary: "#ECEEF8",
      secondary: "#9AA0C2",
      disabled: neutral[600],
    },
    divider: "#2C3052",
    action: {
      hover: "rgba(139,143,247,0.10)",
      selected: "rgba(139,143,247,0.16)",
      focus: "rgba(139,143,247,0.24)",
    },
    table: {
      headerBg: "#2C2018",
      headerText: accent[100],
      rowBg: neutral[900],
    },
  },
} as const;

export type SemanticScheme = (typeof semantic)["light"];

// ── `--lh-*` CSS variables ───────────────────────────────────────────────────
// Emitted on :root by theme.ts (per mode, next to the editor's --rc-* vars) so
// plain CSS, scoped overrides (future per-course accents) and non-MUI surfaces
// can consume semantic roles without importing the theme.

export function semanticCssVars(mode: "light" | "dark"): Record<string, string> {
  const s = semantic[mode];
  return {
    "--lh-surface-page": s.background.default,
    "--lh-surface-card": s.background.paper,
    "--lh-surface-raised": s.background.body,
    "--lh-text-primary": s.text.primary,
    "--lh-text-secondary": s.text.secondary,
    "--lh-text-disabled": s.text.disabled,
    "--lh-border-subtle": s.divider,
    "--lh-action-primary": s.primary.main,
    "--lh-action-primary-strong": s.primary.dark,
    "--lh-action-on-primary": s.primary.contrastText,
    "--lh-accent": s.secondary.main,
    "--lh-feedback-success": s.success.main,
    "--lh-feedback-warning": s.warning.main,
    "--lh-feedback-error": s.error.main,
    "--lh-feedback-info": s.info.main,
    // Course-accent hook (D-125 §12): defaults to the brand action color; the
    // player will override this var (whitelisted values only) in Phase 4.
    "--lh-course-accent": s.primary.main,
  };
}
