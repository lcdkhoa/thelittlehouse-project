// ─── Tier 1 — PRIMITIVE brand tokens · "Nhà Nhỏ" (D-125/D-126) ───────────────
// The single file the owner edits to re-theme the whole site. Values here
// carry NO usage meaning — they are raw ramps and scales. Meaning
// (surface/text/action/feedback) is assigned in `semantic.ts` (tier 2), and
// components only ever read tier 2 via the MUI theme or the `--lh-*` CSS vars.
//
// Ramp keys are ROLE names (primary/accent/premium/…) so a re-brand swaps hex
// values without renaming anything downstream.
//
// Identity: pine green (home, steadfastness) · linen paper (warmth) · son
// vermillion (rare celebration) · straw gold (the premium/Ultra tier color).
// Full spec incl. AA contrast checks: docs/design_philosophy.md.
// ─────────────────────────────────────────────────────────────────────────────

// ── Color ramps (50 → 900/950) ───────────────────────────────────────────────

/** Primary — "Thông" (pine). The action color. */
const primary = {
  50: "#EEF5F0",
  100: "#D9EAE0",
  200: "#B5D6C4",
  300: "#8ABBA1",
  400: "#5C9C7C",
  500: "#38795B",
  600: "#1F5C43", // main (light mode) — 7.9:1 on white
  700: "#174935",
  800: "#113828",
  900: "#0C2A1E",
  950: "#071D14",
} as const;

/** Accent — "Son" (vermillion). Rare, celebratory highlights only — NOT error. */
const accent = {
  50: "#FBEEE9",
  100: "#F7D9CE",
  200: "#EFB4A0",
  300: "#E68D6F",
  400: "#DD6A47",
  500: "#D34A2F",
  600: "#B93E22", // main (light mode) — 5.6:1 on white
  700: "#96311B",
  800: "#732715",
  900: "#521D10",
} as const;

/** Premium — "Rơm" (straw). The paid-tier (Ultra) identity color; doubles as `warning`. */
const premium = {
  50: "#FBF4E4",
  100: "#F6E7C6",
  200: "#EDD298",
  300: "#E1B966",
  400: "#D5A44A",
  500: "#C99339", // main — 5.5:1 with dark contrast text
  600: "#A67526",
  700: "#82591D",
  800: "#604214",
  900: "#422D0E",
} as const;

/** Neutral — "Linen". Warm tinted grays; page grounds, text, borders. */
const neutral = {
  0: "#FFFFFF",
  50: "#FAF7F2", // page background (light)
  100: "#F2EEE6",
  200: "#E7E1D6",
  300: "#D3CCBD",
  400: "#B0A997",
  500: "#8A8371",
  600: "#6B6557",
  700: "#4E4A3F",
  800: "#33302A",
  900: "#211F1B",
  950: "#141813", // page background (dark) — "đêm rừng"
} as const;

/** Success — "Leaf". Progress / correct. Brighter + more saturated than pine. */
const success = {
  50: "#E9F6EE",
  100: "#CDEBD9",
  200: "#A8DCBE",
  300: "#6FBE8F",
  400: "#43A369",
  500: "#23814B",
  600: "#1E6E40",
  700: "#1A5E38",
  800: "#154A2C",
  900: "#0F3520",
} as const;

/** Error — "Crimson". Cool red, deliberately distinct from the son accent. */
const error = {
  50: "#FAEBEE",
  100: "#F4CFD6",
  200: "#EAA7B3",
  300: "#DE7387",
  400: "#CE4A62",
  500: "#BE2E44",
  600: "#A62839",
  700: "#8F2334",
  800: "#6B1A27",
  900: "#4A121B",
} as const;

/** Info — "Lake". Muted slate blue; stays quiet next to the brand hues. */
const info = {
  50: "#EAF2F8",
  100: "#CFE2EF",
  200: "#A9CCE2",
  300: "#78A9C8",
  400: "#4E88AC",
  500: "#2E6D95",
  600: "#285F82",
  700: "#22526F",
  800: "#193C52",
  900: "#112A3A",
} as const;

export const ramps = { primary, accent, premium, neutral, success, error, info } as const;

// ── Fonts ────────────────────────────────────────────────────────────────────
// Families are loaded self-hosted via next/font in src/app/layout.tsx and
// exposed as CSS variables; these stacks add readable fallbacks (incl. VN).
// Display serif (Lora) is restricted to h1–h4 — see docs/design_philosophy.md §2.

export const fonts = {
  display: "var(--font-display), 'Lora', Georgia, 'Times New Roman', serif",
  body: "var(--font-body), 'Nunito Sans', -apple-system, 'Segoe UI', system-ui, sans-serif",
  mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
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
