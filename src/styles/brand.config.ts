// ─── Tier 1 — PRIMITIVE brand tokens ─────────────────────────────────────────
// The single file the owner edits to re-theme the whole site (D-125/D-126).
// Values here carry NO usage meaning — they are raw ramps and scales. Meaning
// (surface/text/action/feedback) is assigned in `semantic.ts` (tier 2), and
// components only ever read tier 2 via the MUI theme or the `--lh-*` CSS vars.
//
// Ramp keys are ROLE names (primary/accent/premium/…) so a re-brand swaps hex
// values without renaming anything downstream.
// ─────────────────────────────────────────────────────────────────────────────

// ── Color ramps (50 → 900/950) ───────────────────────────────────────────────

/** Primary — the action color. */
const primary = {
  50: "#EEF0FF",
  100: "#E0E3FF",
  200: "#C7CBFF",
  300: "#A5A8FB",
  400: "#7C7CF6",
  500: "#5B5BF6",
  600: "#4F46E5", // main (light mode)
  700: "#3F37C2",
  800: "#312B94",
  900: "#23215C",
} as const;

/** Accent — rare, celebratory highlights. Used sparingly. */
const accent = {
  50: "#FFF5EC",
  100: "#FFE7D2",
  200: "#FFCEA6",
  300: "#FFB179",
  400: "#FD9A53",
  500: "#FB8C3C",
  600: "#E0701F",
  700: "#B85716",
  800: "#8A4214",
  900: "#5C2D10",
} as const;

/** Premium — the paid-tier (Ultra) identity color; doubles as `warning`. */
const premium = {
  50: "#FEF6E6",
  100: "#FCEBC9",
  200: "#FADFA8",
  300: "#FFC65C",
  400: "#F9B53E",
  500: "#F5A524",
  600: "#DD921A",
  700: "#C77F12",
  800: "#955F0D",
  900: "#634008",
} as const;

/** Neutral — tinted grays; page grounds, text, borders. */
const neutral = {
  0: "#FFFFFF",
  50: "#F7F8FC", // page background (light)
  100: "#EEF0F8",
  200: "#E2E5F1",
  300: "#CBD0E3",
  400: "#A6ADC8",
  500: "#7E86A6",
  600: "#5A6184",
  700: "#3F4566",
  800: "#282C46",
  900: "#181A2E",
  950: "#0F1020", // page background (dark)
} as const;

/** Success — progress / correct. Distinct from primary. */
const success = {
  50: "#E7FAF3",
  100: "#C8F3E4",
  200: "#92E6CA",
  300: "#5BD4AC",
  400: "#27BC8F",
  500: "#10A37A",
  600: "#0B7C5C",
  700: "#0A6149",
  800: "#0A4A39",
  900: "#08332A",
} as const;

/** Error — destructive / failure. Distinct from accent. */
const error = {
  50: "#FDECEC",
  100: "#FAD1D3",
  200: "#F6A9AE",
  300: "#F4707A",
  400: "#EC5A61",
  500: "#E5484D",
  600: "#CC3A3F",
  700: "#B4262B",
  800: "#871C20",
  900: "#5A1315",
} as const;

/** Info — neutral-informational. Distinct from primary. */
const info = {
  50: "#EAF2FF",
  100: "#D5E4FF",
  200: "#B0CDFF",
  300: "#8FB8FF",
  400: "#63A0FF",
  500: "#3E8BFF",
  600: "#2F74E6",
  700: "#1F5FD0",
  800: "#17469A",
  900: "#0F2F66",
} as const;

export const ramps = { primary, accent, premium, neutral, success, error, info } as const;

// ── Fonts ────────────────────────────────────────────────────────────────────
// Families are loaded self-hosted via next/font in src/app/layout.tsx and
// exposed as CSS variables; these stacks add readable fallbacks (incl. VN).

export const fonts = {
  display:
    "var(--font-display), 'Be Vietnam Pro', -apple-system, 'Segoe UI', system-ui, sans-serif",
  body: "var(--font-body), 'Lexend', -apple-system, 'Segoe UI', system-ui, sans-serif",
  mono: "var(--font-mono), 'JetBrains Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
} as const;

// ── Design scales ────────────────────────────────────────────────────────────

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
