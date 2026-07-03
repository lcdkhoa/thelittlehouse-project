// ─── Tier 2 — SEMANTIC tokens · "Nhà Nhỏ" (D-125/D-126) ─────────────────────
// Assigns MEANING to the tier-1 primitives (brand.config.ts): surfaces, text,
// actions, borders, feedback — one map per color scheme. `theme.ts` projects
// these onto the MUI palette, and `semanticCssVars()` additionally exposes the
// core roles as `--lh-*` CSS variables (the hook for scoped runtime theming,
// e.g. teacher per-course accents — D-125 §12).
//
// Components must read from here (via `theme.palette.*` or `var(--lh-*)`) —
// never from raw hex, never from tier-1 ramps directly.
//
// All main/contrastText pairs are AA-verified — see docs/design_philosophy.md §3.
// ─────────────────────────────────────────────────────────────────────────────

import { ramps } from "./brand.config";

const { primary, accent, premium, neutral, success, error, info } = ramps;

export const semantic = {
  light: {
    primary: {
      main: primary[600], // pine — 7.9:1 on white
      light: primary[400],
      dark: primary[700],
      contrastText: "#FFFFFF",
    },
    secondary: {
      // Son — celebration accent. Reserved for rare highlight moments, NOT error.
      main: accent[600], // 5.6:1 with white text
      light: accent[300],
      dark: accent[700],
      contrastText: "#FFFFFF",
    },
    success: {
      main: success[500], // leaf — 4.9:1 on white
      light: success[300],
      dark: success[700],
      contrastText: "#FFFFFF",
    },
    warning: {
      // Straw — also the premium/Ultra tier identity color.
      main: premium[500], // 5.5:1 with dark text
      light: premium[300],
      dark: premium[700],
      contrastText: "#2E2410",
    },
    error: {
      main: error[500], // crimson — 5.7:1 on white
      light: error[300],
      dark: error[700],
      contrastText: "#FFFFFF",
    },
    info: {
      main: info[500], // lake — 5.6:1 on white
      light: info[300],
      dark: info[700],
      contrastText: "#FFFFFF",
    },
    background: {
      default: neutral[50], // linen page
      paper: neutral[0], // cards
      body: neutral[100], // subtle raised surface
      header: "rgba(250,247,242,0.80)", // glassy chrome
      footer: neutral[100],
    },
    text: {
      primary: "#24211B", // "gỗ mun" — warm near-black ink
      secondary: neutral[600], // 5.8:1 on white
      disabled: neutral[400],
    },
    divider: neutral[200],
    action: {
      hover: "rgba(31,92,67,0.06)",
      selected: "rgba(31,92,67,0.10)",
      focus: "rgba(31,92,67,0.18)",
    },
    table: {
      headerBg: primary[50],
      headerText: primary[800],
      rowBg: neutral[0],
    },
  },

  dark: {
    primary: {
      main: "#8CC3A4", // brighter pine for dark surfaces — 8.4:1 on #141813
      light: "#B0D9C2",
      dark: primary[400],
      contrastText: "#101510",
    },
    secondary: {
      main: accent[300],
      light: "#F0AF97",
      dark: accent[500],
      contrastText: "#2A130B",
    },
    success: {
      main: "#6FCE96",
      light: "#9ADFB6",
      dark: success[500],
      contrastText: "#0F2A1C",
    },
    warning: {
      main: premium[300],
      light: "#ECD096",
      dark: premium[500],
      contrastText: "#2E2410",
    },
    error: {
      main: "#F08A97",
      light: "#F6AFB8",
      dark: error[500],
      contrastText: "#3A0E15",
    },
    info: {
      main: "#7FB3D6",
      light: "#A5C9E3",
      dark: info[500],
      contrastText: "#0E2231",
    },
    background: {
      default: neutral[950], // "đêm rừng"
      paper: "#1F241E",
      body: "#262C25",
      header: "rgba(20,24,19,0.80)",
      footer: "#1F241E",
    },
    text: {
      primary: "#EAEDE6",
      secondary: "#969B8E",
      disabled: "#6E7367",
    },
    divider: "#2A302A",
    action: {
      hover: "rgba(140,195,164,0.10)",
      selected: "rgba(140,195,164,0.16)",
      focus: "rgba(140,195,164,0.24)",
    },
    table: {
      headerBg: "#1C2620",
      headerText: primary[100],
      rowBg: "#1F241E",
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
    // Chrome details consumed by theme.ts component overrides (they must be
    // vars because the single cssVariables theme has no per-mode closure).
    "--lh-selection-bg": mode === "light" ? ramps.primary[100] : "rgba(140,195,164,0.30)",
    "--lh-tooltip-bg": mode === "light" ? neutral[900] : neutral[800],
    "--lh-tooltip-text": mode === "light" ? neutral[0] : s.text.primary,
    "--lh-tooltip-border": mode === "light" ? "transparent" : "rgba(255,255,255,0.14)",
    // r,g,b triple for the elevation ramp: forest-tinted in light, black in dark.
    "--lh-shadow-rgb": mode === "light" ? "28,36,28" : "0,0,0",
    // Neutral overlays/hairlines that used to be mode ternaries in sx.
    "--lh-overlay-faint": mode === "light" ? "rgba(0,0,0,0.01)" : "rgba(255,255,255,0.02)",
    "--lh-overlay-soft": mode === "light" ? "rgba(0,0,0,0.02)" : "rgba(255,255,255,0.04)",
    "--lh-track": mode === "light" ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.08)",
    "--lh-hairline": mode === "light" ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)",
    // Brand gradients (hero band, media placeholder) per scheme.
    "--lh-hero-gradient":
      mode === "light"
        ? `linear-gradient(135deg, ${ramps.primary[50]} 0%, ${ramps.accent[50]} 100%)`
        : `linear-gradient(135deg, ${neutral[900]} 0%, ${neutral[950]} 100%)`,
    "--lh-media-gradient":
      mode === "light"
        ? `linear-gradient(135deg, ${ramps.primary[50]} 0%, ${ramps.primary[100]} 100%)`
        : `linear-gradient(135deg, ${neutral[900]} 0%, ${ramps.primary[900]} 100%)`,
    // Translucent card surface (solid paper in light, glassy paper in dark).
    "--lh-card-glass": mode === "light" ? neutral[0] : "rgba(31,36,30,0.6)",
  };
}
