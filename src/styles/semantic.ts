// ─── Tier 2 — SEMANTIC tokens (D-125/D-126, multi-brand D-154) ───────────────
// Assigns MEANING to the tier-1 primitives: surfaces, text, actions, borders,
// feedback. Since D-154 the hand-tuned scheme values live on each brand's config
// (`src/brands/<id>.ts`, AA-verified there); this module projects a brand onto
// the shapes `theme.ts` consumes and emits the `--lh-*` CSS variables (the hook
// for scoped runtime theming, e.g. teacher per-course accents — D-125 §12). The
// app is light-only.
//
// Components must read from here (via `theme.palette.*` or `var(--lh-*)`) —
// never from raw hex, never from tier-1 ramps directly.
// ─────────────────────────────────────────────────────────────────────────────

import type { BrandConfig } from "@/brands/types";
import {
  LESSON_TYPE_COLOR_VAR,
  LESSON_TYPE_RGB_VAR,
  LESSON_TYPE_WASH_VAR,
  lessonTypeColors,
} from "./lesson-type-colors";
import { buildPagePattern } from "./page-pattern";

export type { SemanticScheme } from "@/brands/types";

// ── `--lh-*` CSS variables ───────────────────────────────────────────────────
// Emitted on :root by theme.ts (next to the editor's --rc-* vars) so plain CSS,
// scoped overrides (per-course accents) and non-MUI surfaces can consume
// semantic roles without importing the theme.

export function semanticCssVars(
  brand: Pick<BrandConfig, "semantic" | "ramps" | "shadowRgbLight" | "shape">,
): Record<string, string> {
  const s = brand.semantic;
  const { ramps } = brand;
  const { neutral } = ramps;
  const pattern = buildPagePattern(s.background.pattern, ramps);
  // Màu 6 loại bài suy từ ramp của chính skin này (D-383). Đặt ở đây chứ không ở
  // theme.ts để `SkinThemeProvider` bọc lại được theo subtree — học sinh thấy màu
  // theo skin của CHỦ khoá học, giống mọi biến --lh-* khác.
  const lessonVars = Object.fromEntries(
    Object.entries(lessonTypeColors(brand)).flatMap(([type, { color, wash, rgb }]) => {
      const k = type as keyof typeof LESSON_TYPE_COLOR_VAR;
      return [
        [LESSON_TYPE_COLOR_VAR[k], color],
        [LESSON_TYPE_WASH_VAR[k], wash],
        [LESSON_TYPE_RGB_VAR[k], rgb],
      ];
    }),
  );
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
    // player overrides this var (whitelisted values only).
    "--lh-course-accent": s.primary.main,
    ...lessonVars,
    // Chrome details consumed by theme.ts component overrides.
    "--lh-selection-bg": ramps.primary[100],
    "--lh-tooltip-bg": neutral[0],
    "--lh-tooltip-text": neutral[900],
    "--lh-tooltip-border": neutral[200],
    // r,g,b triple for the elevation ramp: brand-tinted.
    "--lh-shadow-rgb": brand.shadowRgbLight,
    // Neutral overlays/hairlines.
    "--lh-overlay-faint": "rgba(0,0,0,0.01)",
    "--lh-overlay-soft": "rgba(0,0,0,0.02)",
    "--lh-track": "rgba(0,0,0,0.05)",
    "--lh-hairline": "rgba(0,0,0,0.05)",
    // Brand gradients (hero band, media placeholder).
    "--lh-hero-gradient": `linear-gradient(135deg, ${ramps.primary[50]} 0%, ${ramps.accent[50]} 100%)`,
    "--lh-media-gradient": `linear-gradient(135deg, ${ramps.primary[50]} 0%, ${ramps.primary[100]} 100%)`,
    // Deep brand wash behind the auth split-panel (AuthBrandPanel). Needs the
    // 500→700 end of the ramp, which no semantic role exposes — hence a token
    // here rather than raw ramp access from the component (tier-1 is off-limits
    // to components).
    "--lh-auth-gradient": `linear-gradient(155deg, ${ramps.primary[700]} 0%, ${ramps.primary[600]} 45%, ${ramps.primary[500]} 100%)`,
    // Solid card surface.
    "--lh-card-glass": neutral[0],
    // Hoa văn nền trang (D-354 pha 4) — một TẦNG RIÊNG, không phải màu nền.
    // `--lh-surface-page` ở trên vẫn là màu phẳng; hai biến này chỉ được đọc bởi
    // `body::before` (theme.ts). Độ đậm (`--lh-page-pattern-opacity`) KHÔNG ở
    // đây: nó là lựa chọn của người dùng, in ra `<html>` từ root layout.
    "--lh-page-pattern": pattern.image,
    "--lh-page-pattern-size": pattern.size,
    // Hình khối và thang chữ theo skin (D-433)
    "--lh-radius-xs": `${brand.shape.radius.xs}px`,
    "--lh-radius-sm": `${brand.shape.radius.sm}px`,
    "--lh-radius-md": `${brand.shape.radius.md}px`,
    "--lh-radius-lg": `${brand.shape.radius.lg}px`,
    "--lh-radius-xl": `${brand.shape.radius.xl}px`,
    "--lh-radius-pill": `${brand.shape.radius.pill}px`,
    "--lh-text-2xs": brand.shape.text["2xs"],
    "--lh-text-xs": brand.shape.text.xs,
    "--lh-text-sm": brand.shape.text.sm,
    "--lh-text-md": brand.shape.text.md,
    "--lh-text-base": brand.shape.text.base,
    "--lh-text-lg": brand.shape.text.lg,
    "--lh-text-xl": brand.shape.text.xl,
  };
}
