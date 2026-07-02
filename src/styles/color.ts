// ─── Lumen Design System — "learning as illumination" ───────────────────────
// A bright, premium EdTech identity for a bilingual (vi/en) learning platform.
//
// Concept: light-first surfaces (daylight), an indigo "Focus" primary (depth of
// thought), a sunrise amber-coral "Spark" accent (the moment of understanding),
// and a mint "Growth" support (progress). Dark mode is "night study": deep
// indigo-navy surfaces tied to the brand rather than flat black.
//
// This file is the single source of truth for color. `theme.ts` maps the
// `light`/`dark` sub-objects onto the MUI palette; `tokens` exposes the full
// ramps + scales for direct use and for docs/design_philosophy.md.
// ─────────────────────────────────────────────────────────────────────────────

// ── Brand ramps (50 → 900) ───────────────────────────────────────────────────

const indigo = {
  50: "#EEF0FF",
  100: "#E0E3FF",
  200: "#C7CBFF",
  300: "#A5A8FB",
  400: "#7C7CF6",
  500: "#5B5BF6", // bright brand indigo
  600: "#4F46E5", // primary (action) — unified with ActionButton / editor
  700: "#3F37C2",
  800: "#312B94",
  900: "#23215C",
} as const;

const amber = {
  50: "#FFF5EC",
  100: "#FFE7D2",
  200: "#FFCEA6",
  300: "#FFB179",
  400: "#FD9A53",
  500: "#FB8C3C", // Spark accent
  600: "#E0701F",
  700: "#B85716",
  800: "#8A4214",
  900: "#5C2D10",
} as const;

const mint = {
  50: "#E7FAF3",
  100: "#C8F3E4",
  200: "#92E6CA",
  300: "#5BD4AC",
  400: "#27BC8F",
  500: "#10A37A", // Growth / success
  600: "#0B7C5C",
  700: "#0A6149",
  800: "#0A4A39",
  900: "#08332A",
} as const;

// Neutrals carry a faint indigo/lavender tint so the UI never reads as flat gray.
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

// Light 50/100 tints added so semantic palette ramps (info/error/warning.50)
// resolve for tinted backgrounds — see theme.ts palette augmentation (UI-H1).
const sky = {
  50: "#EAF2FF",
  100: "#D5E4FF",
  300: "#8FB8FF",
  500: "#3E8BFF",
  700: "#1F5FD0",
} as const;
const rose = {
  50: "#FDECEC",
  100: "#FAD1D3",
  300: "#F4707A",
  500: "#E5484D",
  700: "#B4262B",
} as const;
const gold = {
  50: "#FEF6E6",
  100: "#FCEBC9",
  300: "#FFC65C",
  500: "#F5A524",
  700: "#C77F12",
} as const;

// ── Design scales (documented + reusable) ────────────────────────────────────

const radius = {
  xs: 6, // chips, tags, small controls
  sm: 10, // buttons, inputs
  md: 14, // cards (theme default)
  lg: 20, // modals, large panels
  xl: 28, // hero containers, feature blocks
  pill: 9999, // pills, avatars, toggles
} as const;

// 4px base scale (named). NOTE: MUI's spacing(1) = 8px is left at its default so
// existing `sx` layouts don't rescale; use this scale as the design reference.
const space = {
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

const layout = {
  reading: 720, // optimal lesson measure (~70ch)
  content: 1080, // standard content column
  wide: 1280, // full-width shell
  gutter: 24,
} as const;

const motion = {
  fast: "120ms",
  base: "200ms",
  slow: "320ms",
  // Gentle, encouraging ease — slight overshoot reads as "friendly".
  ease: "cubic-bezier(0.2, 0.8, 0.2, 1)",
} as const;

export const tokens = {
  indigo,
  amber,
  mint,
  neutral,
  sky,
  rose,
  gold,
  radius,
  space,
  layout,
  motion,
} as const;

// ── MUI palette mapping ───────────────────────────────────────────────────────

export const color = {
  black: "#000000",
  white: "#FFFFFF",
  tokens,

  light: {
    primary: {
      main: indigo[600], // #4F46E5
      light: indigo[400],
      dark: indigo[700],
      contrastText: "#FFFFFF",
    },
    secondary: {
      // "Spark" — warm accent. Amber needs dark text for contrast.
      main: amber[500],
      light: amber[300],
      dark: amber[600],
      contrastText: "#2A1400",
    },
    success: {
      main: mint[500],
      light: mint[300],
      dark: mint[600],
      contrastText: "#FFFFFF",
    },
    warning: {
      main: gold[500],
      light: gold[300],
      dark: gold[700],
      contrastText: "#2A1400",
    },
    error: {
      main: rose[500],
      light: rose[300],
      dark: rose[700],
      contrastText: "#FFFFFF",
    },
    info: {
      main: sky[500],
      light: sky[300],
      dark: sky[700],
      contrastText: "#FFFFFF",
    },
    background: {
      default: neutral[50], // #F7F8FC daylight
      paper: neutral[0], // #FFFFFF cards
      body: neutral[100], // subtle raised surface
      header: "rgba(247,248,252,0.80)", // glassy chrome
      footer: neutral[100],
    },
    text: {
      primary: "#1B1D33", // deep indigo-ink
      secondary: neutral[600], // muted slate
      disabled: neutral[400],
    },
    divider: neutral[200],
    action: {
      hover: "rgba(79,70,229,0.06)",
      selected: "rgba(79,70,229,0.10)",
      focus: "rgba(79,70,229,0.18)",
    },
    table: {
      headerBg: "#FFF5EC", // tokens.amber[50]
      headerText: "#8A4214", // tokens.amber[800]
      rowBg: "#FFFFFF",
    },
  },

  dark: {
    primary: {
      main: "#8B8FF7", // brighter indigo for dark surfaces
      light: "#ADB0FA",
      dark: indigo[500],
      contrastText: neutral[950],
    },
    secondary: {
      main: "#FFA968",
      light: "#FFC79A",
      dark: amber[500],
      contrastText: "#2A1400",
    },
    success: {
      main: "#3FD9B0",
      light: "#7FE9CE",
      dark: mint[500],
      contrastText: neutral[950],
    },
    warning: {
      main: "#FFC65C",
      light: "#FFD98A",
      dark: gold[500],
      contrastText: "#2A1400",
    },
    error: {
      main: "#FF8A8F",
      light: "#FFB3B6",
      dark: rose[500],
      contrastText: neutral[950],
    },
    info: {
      main: "#6FA8FF",
      light: "#9CC4FF",
      dark: sky[500],
      contrastText: neutral[950],
    },
    background: {
      default: neutral[950], // #0F1020 night-study
      paper: "#181A2E",
      body: "#21243C",
      header: "rgba(15,16,32,0.80)",
      footer: "#181A2E",
    },
    text: {
      primary: "#ECEEF8",
      secondary: "#9AA0C2",
      disabled: "#5A6184",
    },
    divider: "#2C3052",
    action: {
      hover: "rgba(139,143,247,0.10)",
      selected: "rgba(139,143,247,0.16)",
      focus: "rgba(139,143,247,0.24)",
    },
    table: {
      headerBg: "#2C2018", // custom dark amber
      headerText: "#FFE7D2", // tokens.amber[100]
      rowBg: "#181A2E",
    },
  },
} as const;
