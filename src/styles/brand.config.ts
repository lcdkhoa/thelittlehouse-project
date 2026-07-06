// ─── Tier 1 — PRIMITIVE brand tokens (D-125/D-126, multi-brand D-154) ────────
// Since D-154 the per-brand values (color ramps, fonts, semantic schemes) live
// in `src/brands/<id>.ts` — one file per brand, resolved per request from the
// Host header. This module keeps two things:
//
//   1. The BRAND-AGNOSTIC design scales (radius/space/layout/motion): the
//      "Nhà Nhỏ" layout discipline applies to every brand — a re-brand swaps
//      hues and voices, not geometry.
//   2. Back-compat re-exports of the DEFAULT brand's ramps/fonts, because
//      `color.ts` (the legacy `tokens` shim) and server-side default-brand
//      code (admin emails) still import from here.
//
// Components must keep reading tier 2 via the MUI theme or the `--lh-*` CSS
// vars — never tier-1 ramps directly (they would freeze the default brand's
// hues into a multi-brand surface).
// ─────────────────────────────────────────────────────────────────────────────

import { nhaNho } from "@/brands/nha-nho";

// ── Default-brand primitives (back-compat; see header note) ─────────────────

export const ramps = nhaNho.ramps;
export const fonts = nhaNho.fonts;

// ── Design scales (brand-agnostic) ───────────────────────────────────────────

export const radius = {
  xs: 6, // chips, tags, small controls
  sm: 10, // buttons, inputs
  md: 14, // cards (theme default)
  lg: 20, // modals, large panels
  xl: 28, // hero containers, feature blocks
  pill: 9999, // pills, avatars, toggles
} as const;

// 4px base scale (named). NOTE: MUI's spacing(1) = 8px is left at its default so
// existing `sx` layouts don't rescale; use this scale as the design reference.
export const space = {
  0: 0,
  px: 1,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
  20: 80,
  24: 96,
  32: 128,
} as const;

export const layout = {
  reading: 720, // optimal lesson measure (~70ch)
  content: 1080, // standard content column
  wide: 1280, // full-width shell
  gutter: 24,
} as const;

export const motion = {
  fast: "120ms",
  base: "200ms",
  slow: "320ms",
  // Gentle, encouraging ease — slight overshoot reads as "friendly".
  ease: "cubic-bezier(0.2, 0.8, 0.2, 1)",
} as const;
