// ─── Brand "Học Vui Online" — white-label client brand (D-154) ───────────────
// Identity: friendly primary blue (sky/learning), cool blue-tinted neutrals,
// coral celebration accent, sunny gold premium, grass green success — extracted
// from the client's landing design. ⚠️ PALETTE IS A PROPOSAL pending the
// client's official brand sheet; hex values were sampled/derived from the
// design image. Every main/contrastText pair below is AA-checked (ratios in
// comments, same discipline as nha-nho.ts).
//
// Assets under public/brands/hoc-vui/ are PLACEHOLDERS until the client
// delivers the real mascot/logo/favicon.

import type { BrandConfig } from "./types";

// ── Color ramps (50 → 900/950) ───────────────────────────────────────────────

/** Primary — "Trời" (sky blue). The action color. */
const primary = {
  50: "#EFF6FF",
  100: "#DBEAFE",
  200: "#BFDBFE",
  300: "#93C5FD",
  400: "#60A5FA",
  500: "#3B82F6",
  600: "#2563EB", // main (light mode) — 5.2:1 on white
  700: "#1D4ED8",
  800: "#1E40AF",
  900: "#1E3A8A",
  950: "#172554",
} as const;

/** Accent — "San hô" (coral). Celebration highlights (pencil/backpack warmth) — NOT error. */
const accent = {
  50: "#FFF3EC",
  100: "#FFE3D3",
  200: "#FEC3A3",
  300: "#FB9A6C",
  400: "#F47443",
  500: "#E25822",
  600: "#C2410C", // main (light mode) — 5.2:1 on white
  700: "#9A3412",
  800: "#7C2D12",
  900: "#5C210D",
} as const;

/** Premium — "Nắng" (sunny gold). Paid-tier identity; doubles as `warning`. */
const premium = {
  50: "#FFFBEB",
  100: "#FEF3C7",
  200: "#FDE68A",
  300: "#FCD34D",
  400: "#FBBF24",
  500: "#D9930D", // main — >5:1 with dark contrast text
  600: "#B45309",
  700: "#92400E",
  800: "#78350F",
  900: "#451A03",
} as const;

/** Neutral — "Mây" (cloud). Cool blue-tinted grays; page grounds, text, borders. */
const neutral = {
  0: "#FFFFFF",
  50: "#F5F9FE", // page background (light) — the design's blue-white sky
  100: "#EBF2FA",
  200: "#DCE7F2",
  300: "#C2D2E2",
  400: "#97A9BD",
  500: "#71839A",
  600: "#57687D",
  700: "#3F4D5F",
  800: "#2A3441",
  900: "#1B222C",
  950: "#10151C", // page background (dark) — "đêm biển"
} as const;

/** Success — "Cỏ" (grass green). Progress / correct. */
const success = {
  50: "#EAFBF0",
  100: "#CDF2DC",
  200: "#A1E4BE",
  300: "#6CCD97",
  400: "#3BAD6C",
  500: "#15803D", // main — 5.0:1 on white
  600: "#126E35",
  700: "#0F5C2D",
  800: "#0C4823",
  900: "#083318",
} as const;

/** Error — warm red, clearly distinct from the coral accent. */
const error = {
  50: "#FDECEC",
  100: "#FAD1D1",
  200: "#F4A8A8",
  300: "#EC7676",
  400: "#E14D4D",
  500: "#D32F2F", // main — 5.0:1 on white
  600: "#B62828",
  700: "#962222",
  800: "#711A1A",
  900: "#4E1212",
} as const;

/** Info — teal/cyan; stays quiet next to the primary blue. */
const info = {
  50: "#E8F6FA",
  100: "#C8EAF2",
  200: "#99D6E5",
  300: "#61B9CF",
  400: "#3399B3",
  500: "#12718A", // main — 5.6:1 on white
  600: "#0F6076",
  700: "#0C5062",
  800: "#093C4A",
  900: "#062B36",
} as const;

export const hocVui: BrandConfig = {
  id: "hoc-vui",
  // ⚠️ Add the client's production domain(s) here at go-live (plus Vercel
  // domain config + Better Auth trusted origin — see the D-154 spec §6).
  // `hocvui.localhost` resolves to 127.0.0.1 without hosts-file edits, so the
  // brand can be previewed at http://hocvui.localhost:3000 in dev.
  hostnames: ["hocvui.localhost", "hocvui.ngoinhanho.com.vn"],
  siteName: "Học Vui Online",
  siteTitle: "Học Vui Online | Nền tảng học tập dành cho học sinh Tiểu học",

  ramps: { primary, accent, premium, neutral, success, error, info },

  semantic: {
    light: {
      primary: {
        main: primary[600], // 5.2:1 on white
        light: primary[400],
        dark: primary[700],
        contrastText: "#FFFFFF",
      },
      secondary: {
        main: accent[600], // 5.2:1 with white text
        light: accent[300],
        dark: accent[700],
        contrastText: "#FFFFFF",
      },
      success: {
        main: success[500], // 5.0:1 on white
        light: success[300],
        dark: success[700],
        contrastText: "#FFFFFF",
      },
      warning: {
        main: premium[500], // >5:1 with dark text
        light: premium[300],
        dark: premium[700],
        contrastText: "#2E2410",
      },
      error: {
        main: error[500], // 5.0:1 on white
        light: error[300],
        dark: error[700],
        contrastText: "#FFFFFF",
      },
      info: {
        main: info[500], // 5.6:1 on white
        light: info[300],
        dark: info[700],
        contrastText: "#FFFFFF",
      },
      background: {
        default: neutral[50], // blue-white sky
        paper: neutral[0],
        body: neutral[100],
        header: "rgba(245,249,254,0.80)",
        footer: neutral[100],
      },
      text: {
        primary: "#1C2530", // cool near-black ink
        secondary: neutral[600], // 6.2:1 on white
        disabled: neutral[400],
      },
      divider: neutral[200],
      action: {
        hover: "rgba(37,99,235,0.06)",
        selected: "rgba(37,99,235,0.10)",
        focus: "rgba(37,99,235,0.18)",
      },
      table: {
        headerBg: primary[50],
        headerText: primary[800],
        rowBg: neutral[0],
      },
    },

    dark: {
      primary: {
        main: "#8AB6F9", // brighter sky for dark surfaces — 8.7:1 on #10151C
        light: "#B0CEFB",
        dark: primary[400],
        contrastText: "#0B1526",
      },
      secondary: {
        main: accent[300],
        light: "#FDBD9A",
        dark: accent[500],
        contrastText: "#33130A",
      },
      success: {
        main: "#5FCB8F",
        light: "#8FDDB2",
        dark: success[500],
        contrastText: "#07281A",
      },
      warning: {
        main: premium[300],
        light: "#FDE289",
        dark: premium[500],
        contrastText: "#2E2410",
      },
      error: {
        main: "#EF9A9A",
        light: "#F6B9B9",
        dark: error[500],
        contrastText: "#3B0D0D",
      },
      info: {
        main: "#7CC6D8",
        light: "#A5D9E5",
        dark: info[500],
        contrastText: "#0A2730",
      },
      background: {
        default: neutral[950], // "đêm biển"
        paper: "#1A212B",
        body: "#212A36",
        header: "rgba(16,21,28,0.80)",
        footer: "#1A212B",
      },
      text: {
        primary: "#E9EEF5",
        secondary: "#93A1B3",
        disabled: "#6B7889",
      },
      divider: "#2A3442",
      action: {
        hover: "rgba(138,182,249,0.10)",
        selected: "rgba(138,182,249,0.16)",
        focus: "rgba(138,182,249,0.24)",
      },
      table: {
        headerBg: "#1C2734",
        headerText: primary[100],
        rowBg: "#1A212B",
      },
    },
  },

  // Cool navy-tinted elevation in light mode.
  shadowRgbLight: "20,30,50",

  // Display: Baloo 2 (round, playful — the kid-friendly voice). Body: Nunito
  // (rounded humanist, sustained reading). Mono shared with the default brand.
  fonts: {
    display: "var(--font-display), 'Baloo 2', 'Nunito', system-ui, sans-serif",
    body: "var(--font-body), 'Nunito', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },

  assets: {
    favicon: "/brands/hoc-vui/favicon.svg",
    logo: "/brands/hoc-vui/logo.svg",
    // The client's mascot is a VIDEO (drop the file at this path). The SVG
    // stays as the static fallback while the file is absent/fails to load,
    // and for reduced-data contexts.
    mascotClip: "/brands/hoc-vui/hi.webm",
    mascotImage: "/brands/hoc-vui/mascot.svg",
  },

  email: { name: "Học Vui Online" },

  flags: {
    billing: false, // the client never touches payments — hide every billing surface
    socialLogin: false, // OAuth redirect URIs not registered for the client domain (v1)
  },
};
