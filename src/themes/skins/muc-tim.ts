// ─── Theme Skin: Mực Tím (`muc-tim`) ──────────────────────────────────────────
// Targeted for secondary / middle school level ("Mực tím / giấy kem").
// Identity: Mực tím (#5C3A9E) · Hồng phấn (#C2306B) · Giấy kem (#FAF7F1).
// Fonts: Baloo 2 (display) + Be Vietnam Pro (body).
// All main/contrastText pairs AA verified (contrast >= 4.5:1). Every ratio in
// this file is machine-checked against the colour by `skins.test.ts` (D-357) —
// edit a hex and the test fails until you update its comment.

import { DEFAULT_SHAPE } from "@/styles/default-shape";
import type { ThemeSkin } from "../types";

const primary = {
  50: "#F2EDFA",
  100: "#E3D8F4",
  200: "#C6B1E8",
  300: "#A78AD7",
  400: "#8A65C7",
  500: "#714AB2",
  600: "#5C3A9E", // main — 8.22:1 on white
  700: "#472C7C",
  800: "#331E5B",
  900: "#21123F",
} as const;

const accent = {
  50: "#FBF0F5",
  100: "#F6D9E5",
  200: "#EEB1CB",
  300: "#E58BAF",
  400: "#DB5D90",
  500: "#D03F78",
  600: "#C2306B", // main — 5.34:1 on white
  700: "#9E2355",
  800: "#7A1A41",
  900: "#56102D",
} as const;

const premium = {
  50: "#FAF4E6",
  100: "#F3E6C8",
  200: "#E5CF97",
  300: "#D7B666",
  400: "#C99B3D",
  500: "#C99339", // main — 5.91:1 with dark contrast text #241F2B
  600: "#A17427",
  700: "#7B571B",
  800: "#573D10",
  900: "#392709",
} as const;

const neutral = {
  0: "#FFFFFF",
  50: "#FAF7F1", // page background
  100: "#F2ECE2", // body surface
  200: "#E4DACB", // divider
  300: "#D0C3B0",
  400: "#AC9D87",
  500: "#897C67",
  600: "#6B6255", // secondary text — 5.99:1 on white
  700: "#4F473C",
  800: "#342E26",
  900: "#241F2B", // primary text — 16.08:1 on white
  950: "#16131C",
} as const;

const success = {
  50: "#EAF7EF",
  100: "#CEEEDC",
  200: "#A5DEC0",
  300: "#74CA9F",
  400: "#49B481",
  500: "#249965",
  600: "#1B7E52", // main — 5.06:1 on white
  700: "#146340",
  800: "#0E482F",
  900: "#08301F",
} as const;

const error = {
  50: "#FAEBEE",
  100: "#F4CFD6",
  200: "#EAA7B3",
  300: "#DE7387",
  400: "#CE4A62",
  500: "#BE2E44", // main — 5.73:1 on white
  600: "#A62839",
  700: "#8F2334",
  800: "#6B1A27",
  900: "#4A121B",
} as const;

const info = {
  50: "#EAF2F8",
  100: "#CFE2EF",
  200: "#A9CCE2",
  300: "#78A9C8",
  400: "#4E88AC",
  500: "#2E6D95", // main — 5.62:1 on white
  600: "#285F82",
  700: "#22526F",
  800: "#193C52",
  900: "#112A3A",
} as const;

export const mucTim: ThemeSkin = {
  ramps: { primary, accent, premium, neutral, success, error, info },
  semantic: {
    primary: {
      main: primary[600], // 8.22:1 on white
      light: primary[400],
      dark: primary[700],
      contrastText: "#FFFFFF",
    },
    secondary: {
      main: accent[600], // 5.34:1 on white
      light: accent[300],
      dark: accent[700],
      contrastText: "#FFFFFF",
    },
    success: {
      main: success[600], // 5.06:1 on white
      light: success[300],
      dark: success[700],
      contrastText: "#FFFFFF",
    },
    warning: {
      main: premium[500], // 5.91:1 with dark text #241F2B
      light: premium[300],
      dark: premium[700],
      contrastText: "#241F2B",
    },
    error: {
      main: error[500], // 5.73:1 on white
      light: error[300],
      dark: error[700],
      contrastText: "#FFFFFF",
    },
    info: {
      main: info[500], // 5.62:1 on white
      light: info[300],
      dark: info[700],
      contrastText: "#FFFFFF",
    },
    background: {
      default: neutral[50], // #FAF7F1
      paper: neutral[0], // #FFFFFF
      body: neutral[100], // #F2ECE2
      header: "rgba(250,247,241,0.80)",
      footer: neutral[100],
      pattern: "ruled", // "Vở kẻ ngang" — dòng kẻ 28px + vạch lề
    },
    text: {
      primary: neutral[900], // #241F2B
      secondary: neutral[600], // #6B6255
      disabled: neutral[400],
    },
    divider: neutral[200], // #E4DACB
    action: {
      hover: "rgba(92,58,158,0.06)",
      selected: "rgba(92,58,158,0.10)",
      focus: "rgba(92,58,158,0.18)",
    },
    table: {
      headerBg: primary[50],
      headerText: primary[800],
      rowBg: neutral[0],
    },
  },
  shadowRgbLight: "40,28,60",
  shape: {
    ...DEFAULT_SHAPE,
    radiusScale: 0.35,
    buttonShape: "radius",
    inputStyle: "underline",
    borderWidth: 1,
    shadowStyle: "none",
    surface: "outlined",
    density: "regular",
    typeRatio: 1.2,
  },
  fonts: {
    display: "var(--font-literata), 'Literata', serif",
    body: "var(--font-bevn), 'Be Vietnam Pro', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-plex-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
};
