// ─── Tier 2 — SEMANTIC tokens (D-125/D-126, multi-brand D-154) ───────────────
// Assigns MEANING to the tier-1 primitives: surfaces, text, actions, borders,
// feedback — one map per color scheme. Since D-154 the hand-tuned scheme values
// live on each brand's config (`src/brands/<id>.ts`, AA-verified there); this
// module projects a brand onto the shapes `theme.ts` consumes and emits the
// `--lh-*` CSS variables (the hook for scoped runtime theming, e.g. teacher
// per-course accents — D-125 §12).
//
// Components must read from here (via `theme.palette.*` or `var(--lh-*)`) —
// never from raw hex, never from tier-1 ramps directly.
// ─────────────────────────────────────────────────────────────────────────────

import { getBrand } from "@/brands/registry";
import type { BrandConfig } from "@/brands/types";

export type { SemanticScheme } from "@/brands/types";

/** Both color schemes for a brand (the shape `theme.ts` builds palettes from). */
export function buildSemantic(brand: BrandConfig): BrandConfig["semantic"] {
  return brand.semantic;
}

// Back-compat: the default brand's schemes (pre-D-154 shape).
export const semantic = getBrand().semantic;

// ── `--lh-*` CSS variables ───────────────────────────────────────────────────
// Emitted on :root by theme.ts (per mode, next to the editor's --rc-* vars) so
// plain CSS, scoped overrides (future per-course accents) and non-MUI surfaces
// can consume semantic roles without importing the theme.

export function semanticCssVars(
  brand: BrandConfig,
  mode: "light" | "dark",
): Record<string, string> {
  const s = brand.semantic[mode];
  const { ramps } = brand;
  const { neutral } = ramps;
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
    // Dark selection tint derives from the dark primary main at 30% alpha.
    "--lh-selection-bg": mode === "light" ? ramps.primary[100] : hexToRgba(s.primary.main, 0.3),
    "--lh-tooltip-bg": mode === "light" ? neutral[900] : neutral[800],
    "--lh-tooltip-text": mode === "light" ? neutral[0] : s.text.primary,
    "--lh-tooltip-border": mode === "light" ? "transparent" : "rgba(255,255,255,0.14)",
    // r,g,b triple for the elevation ramp: brand-tinted in light, black in dark.
    "--lh-shadow-rgb": mode === "light" ? brand.shadowRgbLight : "0,0,0",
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
    "--lh-card-glass": mode === "light" ? neutral[0] : hexToRgba(s.background.paper, 0.6),
  };
}

/** #RRGGBB → rgba(r,g,b,a). Brand configs store opaque hex; translucent chrome
 *  details derive from them here so each brand stays a flat list of hex values. */
function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
