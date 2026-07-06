// ─── Brand "Ngôi Nhà Nhỏ" — the default brand (D-125/D-126, extracted D-154) ──
// Values moved VERBATIM from src/styles/brand.config.ts (tier-1 ramps) and
// src/styles/semantic.ts (hand-tuned schemes) so the extraction is a pure
// refactor: zero visual diff. Identity: pine green (home, steadfastness) ·
// linen paper (warmth) · son vermillion (rare celebration) · straw gold
// (premium/Ultra). Full spec incl. AA contrast checks: docs/design_philosophy.md.

import type { BrandConfig } from "./types";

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

export const nhaNho: BrandConfig = {
  id: "nha-nho",
  // The default brand claims no hosts — every unclaimed host resolves to it.
  hostnames: [],
  siteName: "Ngôi Nhà Nhỏ",
  siteTitle: "Ngôi Nhà Nhỏ | Online Education Platform",

  ramps: { primary, accent, premium, neutral, success, error, info },

  semantic: {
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
  },

  // Forest-tinted elevation in light mode.
  shadowRgbLight: "28,36,28",

  // Display serif (Lora) is restricted to h1–h4 — see docs/design_philosophy.md §2.
  fonts: {
    display: "var(--font-display), 'Lora', Georgia, 'Times New Roman', serif",
    body: "var(--font-body), 'Nunito Sans', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },

  assets: {
    favicon: "/icon.ico",
    mascotClip: "/clips/hi.webm",
  },

  email: { name: "Ngôi Nhà Nhỏ" },

  flags: {
    billing: true,
    socialLogin: true,
  },
};
