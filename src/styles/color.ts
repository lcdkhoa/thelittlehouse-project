// ─── Compatibility shim over the 3-tier token system (D-125) ─────────────────
// Tier 1 (primitive ramps/scales) lives in `brand.config.ts`; tier 2 (semantic
// light/dark maps) lives in `semantic.ts`. This module preserves the historic
// `tokens` / `color` export shape so existing imports keep working.
//
// NOTE: the legacy ramp names below (`indigo`, `amber`, `mint`, …) are
// ALIASES of the role-named ramps and no longer promise a hue — after a
// re-brand, `tokens.indigo` is simply "the primary ramp". New code should
// prefer the role names (`tokens.primary`, `tokens.accent`, …) or, better,
// the semantic layer via `theme.palette.*`.
// ─────────────────────────────────────────────────────────────────────────────

import { fonts, layout, motion, radius, ramps, space } from "./brand.config";
import { semantic } from "./semantic";

export const tokens = {
  // Role-named ramps (preferred).
  primary: ramps.primary,
  accent: ramps.accent,
  premium: ramps.premium,
  success: ramps.success,
  error: ramps.error,
  info: ramps.info,

  // Legacy aliases (v1 hue names) — kept so existing `sx` code compiles.
  indigo: ramps.primary,
  amber: ramps.accent,
  mint: ramps.success,
  neutral: ramps.neutral,
  sky: ramps.info,
  rose: ramps.error,
  gold: ramps.premium,

  // Scales.
  radius,
  space,
  layout,
  motion,
  fonts,
} as const;

export const color = {
  black: "#000000",
  white: "#FFFFFF",
  tokens,

  light: semantic.light,
  dark: semantic.dark,
} as const;
