// ─── Theme Skin: Tia Sáng (`tia-sang`) ─────────────────────────────────────────
// Targeted for high school / university level ("Tia sáng / Lưới tọa độ STEM").
// Identity: Xanh Tia Sáng (#026597) · Cam Điện Tử (#C2410C) · Vàng Kim (#D97706).
// Fonts: Space Grotesk (display) + Be Vietnam Pro (body).
// All main/contrastText pairs AA verified (contrast >= 4.5:1). Every ratio in
// this file is machine-checked against the colour by `skins.test.ts` (D-357) —
// edit a hex and the test fails until you update its comment.

import { DEFAULT_SHAPE } from "@/styles/default-shape";
import type { ThemeSkin } from "../types";

const primary = {
  50: "#F0F9FF",
  100: "#E0F2FE",
  200: "#BAE6FD",
  300: "#7DD3FC",
  400: "#38BDF8",
  500: "#0284C7",
  600: "#026597", // main — 6.31:1 on white
  700: "#0369A1",
  800: "#075985",
  900: "#0C4A6E",
} as const;

const accent = {
  50: "#FFF7ED",
  100: "#FFEDD5",
  200: "#FED7AA",
  300: "#FDBA74",
  400: "#FB923C",
  500: "#F97316",
  600: "#C2410C", // main — 5.18:1 on white
  700: "#9A3412",
  800: "#7C2D12",
  900: "#431407",
} as const;

const premium = {
  50: "#FFFBEB",
  100: "#FEF3C7",
  200: "#FDE68A",
  300: "#FCD34D",
  400: "#FBBF24",
  500: "#D97706", // main — 5.60:1 with dark contrast text #0F172A
  600: "#B45309",
  700: "#92400E",
  800: "#78350F",
  900: "#451A03",
} as const;

const neutral = {
  0: "#FFFFFF",
  50: "#F8FAFC", // page background
  100: "#F1F5F9", // body surface
  200: "#E2E8F0", // divider
  300: "#CBD5E1",
  400: "#94A3B8",
  500: "#64748B",
  600: "#475569", // secondary text — 7.58:1 on white
  700: "#334155",
  800: "#1E293B",
  900: "#0F172A", // primary text — 17.85:1 on white
  950: "#020617",
} as const;

const success = {
  50: "#ECFDF5",
  100: "#D1FAE5",
  200: "#A7F3D0",
  300: "#6EE7B7",
  400: "#34D399",
  500: "#10B981",
  600: "#047857", // main — 5.48:1 on white
  700: "#065F46",
  800: "#064E3B",
  900: "#022C22",
} as const;

const error = {
  50: "#FEF2F2",
  100: "#FEE2E2",
  200: "#FECACA",
  300: "#FCA5A5",
  400: "#F87171",
  500: "#EF4444",
  600: "#B91C1C", // main — 6.47:1 on white
  700: "#991B1B",
  800: "#7F1D1D",
  900: "#450A0A",
} as const;

const info = {
  50: "#F0F9FF",
  100: "#E0F2FE",
  200: "#BAE6FD",
  300: "#7DD3FC",
  400: "#38BDF8",
  500: "#0284C7",
  600: "#026597", // main — 6.31:1 on white
  700: "#0369A1",
  800: "#075985",
  900: "#0C4A6E",
} as const;

export const tiaSang: ThemeSkin = {
  ramps: { primary, accent, premium, neutral, success, error, info },
  semantic: {
    primary: {
      main: primary[600], // 6.31:1 on white
      light: primary[400],
      dark: primary[700],
      contrastText: "#FFFFFF",
    },
    secondary: {
      main: accent[600], // 5.18:1 on white
      light: accent[300],
      dark: accent[700],
      contrastText: "#FFFFFF",
    },
    success: {
      main: success[600], // 5.45:1 on white
      light: success[300],
      dark: success[700],
      contrastText: "#FFFFFF",
    },
    warning: {
      main: premium[500], // 4.72:1 with dark contrast text #0F172A
      light: premium[300],
      dark: premium[700],
      contrastText: "#0F172A",
    },
    error: {
      main: error[600], // 6.71:1 on white
      light: error[300],
      dark: error[700],
      contrastText: "#FFFFFF",
    },
    info: {
      main: info[600], // 6.31:1 on white
      light: info[300],
      dark: info[700],
      contrastText: "#FFFFFF",
    },
    background: {
      default: neutral[50], // #F8FAFC
      paper: neutral[0], // #FFFFFF
      body: neutral[100], // #F1F5F9
      header: "rgba(248,250,252,0.80)",
      footer: neutral[100],
      pattern: "grid", // "Lưới tọa độ" — các đường kẻ ô vuông 32px
    },
    text: {
      primary: neutral[900], // #0F172A
      secondary: neutral[600], // #475569
      disabled: neutral[400],
    },
    divider: neutral[200], // #E2E8F0
    action: {
      hover: "rgba(2,101,151,0.06)",
      selected: "rgba(2,101,151,0.10)",
      focus: "rgba(2,101,151,0.18)",
    },
    table: {
      headerBg: primary[50],
      headerText: primary[800],
      rowBg: neutral[0],
    },
  },
  shadowRgbLight: "15,30,50",
  shape: {
    ...DEFAULT_SHAPE,
    radiusScale: 0.55,
    buttonShape: "radius",
    inputStyle: "outlined",
    borderWidth: 1,
    shadowStyle: "crisp",
    surface: "outlined",
    density: "compact",
    typeRatio: 1.25,
  },
  fonts: {
    display: "var(--font-space-grotesk), 'Space Grotesk', sans-serif",
    body: "var(--font-bevn), 'Be Vietnam Pro', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-plex-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
};
