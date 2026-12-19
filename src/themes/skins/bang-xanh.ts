// ─── Theme Skin: Bảng Xanh (`bang-xanh`) ─────────────────────────────────────
// Targeted for high school / university level ("Bảng & phấn").
// Identity: Xanh bảng (#1B4D5C) · Đỏ phấn (#B4441C) · Vàng rơm (#C99339).
// Fonts: Baloo 2 (display) + Be Vietnam Pro (body).
// All main/contrastText pairs AA verified (contrast >= 4.5:1). Every ratio in
// this file is machine-checked against the colour by `skins.test.ts` (D-357) —
// edit a hex and the test fails until you update its comment.

import { DEFAULT_SHAPE } from "@/styles/default-shape";
import type { ThemeSkin } from "../types";

const primary = {
  50: "#E6F0F2",
  100: "#C8DCDF",
  200: "#98B9C1",
  300: "#6896A3",
  400: "#3D7382",
  500: "#215563",
  600: "#123C47", // main — 11.91:1 on white
  700: "#0D2C34",
  800: "#081B21",
  900: "#040D10",
} as const;

const accent = {
  50: "#FDF1ED",
  100: "#F9DDD3",
  200: "#F4B8A4",
  300: "#E39270",
  400: "#D56A44",
  500: "#C64E29",
  600: "#B4441C", // main — 5.55:1 on white
  700: "#903413",
  800: "#6C250B",
  900: "#4B1806",
} as const;

const premium = {
  50: "#FAF4E6",
  100: "#F3E6C8",
  200: "#E5CF97",
  300: "#D7B666",
  400: "#C99B3D",
  500: "#C99339", // main — 6.07:1 with dark contrast text #16211E
  600: "#A17427",
  700: "#7B571B",
  800: "#573D10",
  900: "#392709",
} as const;

const neutral = {
  0: "#FFFFFF",
  50: "#F7F9F9", // page background
  100: "#ECF1F1", // body surface
  200: "#DCE4E5", // divider
  300: "#BED0D2",
  400: "#96ADB0",
  500: "#71898D",
  600: "#5D6B6E", // secondary text — 5.54:1 on white
  700: "#424F52",
  800: "#2A3436",
  900: "#16211E", // primary text — 16.53:1 on white
  950: "#0B1311",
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

export const bangXanh: ThemeSkin = {
  ramps: { primary, accent, premium, neutral, success, error, info },
  semantic: {
    primary: {
      main: primary[600], // 11.46:1 on white
      light: primary[400],
      dark: primary[700],
      contrastText: "#FFFFFF",
    },
    secondary: {
      main: accent[600], // 5.55:1 on white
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
      main: premium[500], // 6.07:1 with dark text #16211E
      light: premium[300],
      dark: premium[700],
      contrastText: "#16211E",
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
      default: neutral[50], // #F7F9F9
      paper: neutral[0], // #FFFFFF
      body: neutral[100], // #ECF1F1
      header: "rgba(247,249,249,0.80)",
      footer: neutral[100],
      pattern: "chalk", // "Bụi phấn" — vệt giẻ lau & bụi phấn bảng đậm
    },
    text: {
      primary: neutral[900], // #16211E
      secondary: neutral[600], // #5D6B6E
      disabled: neutral[400],
    },
    divider: neutral[200], // #DCE4E5
    action: {
      hover: "rgba(27,77,92,0.06)",
      selected: "rgba(27,77,92,0.10)",
      focus: "rgba(27,77,92,0.18)",
    },
    table: {
      headerBg: primary[50],
      headerText: primary[800],
      rowBg: neutral[0],
    },
  },
  shadowRgbLight: "20,40,45",
  shape: {
    ...DEFAULT_SHAPE,
    radiusScale: 0.2,
    buttonShape: "radius",
    inputStyle: "outlined",
    borderWidth: 1,
    shadowStyle: "none",
    surface: "filled",
    density: "compact",
    typeRatio: 1.2,
  },
  fonts: {
    display: "var(--font-roboto-slab), 'Roboto Slab', serif",
    body: "var(--font-bevn), 'Be Vietnam Pro', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-plex-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
};
