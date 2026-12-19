// ─── Theme Skin: Trời Xanh (`hoc-vui`) ────────────────────────────────────────
// Targeted for primary / elementary level ("Trời xanh và mây trắng").
// Identity: Trời (#2563EB) · San hô (#C2410C) · Nắng (#D9930D) · Mây (neutral
// xanh lạnh). Fonts: Comfortaa (display) + Nunito (body).
//
// NGUỒN GỐC (D-378): bộ màu này trước đây là brand white-label `src/brands/
// hoc-vui.ts`. Hợp đồng kết thúc ⇒ phần IDENTITY (tên site, logo, mascot,
// hostname, cờ billing, landing riêng) đã bị xoá; phần THỊ GIÁC ở lại đây làm
// một skin dùng chung, chọn được từ /account/theme như mọi skin khác.
// `ThemeId` giữ nguyên chuỗi `"hoc-vui"` **có chủ đích**: `User.themePreset`
// trong DB đang lưu chuỗi này cho người dùng thật — đổi id là phải migration,
// quên một hàng là họ âm thầm rơi về skin mặc định (`resolveSkinId` fail-closed).
// Tên hiển thị đã đổi sang "Trời xanh" ở `themes.names.hoc-vui` (vi + en).
//
// All main/contrastText pairs AA verified (contrast >= 4.5:1). Every ratio in
// this file is machine-checked against the colour by `skins.test.ts` (D-357) —
// edit a hex and the test fails until you update its comment.
// ⚠ `error` (#D32F2F) is the tightest pair in the set at 4.98:1: only 0.48 above
// the AA floor. Darken it, don't lighten it.

import { DEFAULT_SHAPE } from "@/styles/default-shape";
import type { ThemeSkin } from "../types";

/** Primary — "Trời" (sky blue). The action color. */
const primary = {
  50: "#EFF6FF",
  100: "#DBEAFE",
  200: "#BFDBFE",
  300: "#93C5FD",
  400: "#60A5FA",
  500: "#3B82F6",
  600: "#2563EB", // main — 5.17:1 on white
  700: "#1D4ED8",
  800: "#1E40AF",
  900: "#1E3A8A",
  950: "#172554",
} as const;

/** Accent — "San hô" (coral). Celebration highlights — NOT error. */
const accent = {
  50: "#FFF3EC",
  100: "#FFE3D3",
  200: "#FEC3A3",
  300: "#FB9A6C",
  400: "#F47443",
  500: "#E25822",
  600: "#C2410C", // main — 5.18:1 on white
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
  500: "#D9930D", // main — 5.91:1 with dark contrast text #2E2410
  600: "#B45309",
  700: "#92400E",
  800: "#78350F",
  900: "#451A03",
} as const;

/** Neutral — "Mây" (cloud). Cool blue-tinted grays; page grounds, text, borders. */
const neutral = {
  0: "#FFFFFF",
  50: "#F5F9FE", // page background — the blue-white sky
  100: "#EBF2FA",
  200: "#DCE7F2",
  300: "#C2D2E2",
  400: "#97A9BD",
  500: "#71839A",
  600: "#57687D", // secondary text — 5.70:1 on white
  700: "#3F4D5F",
  800: "#2A3441",
  900: "#1B222C",
  950: "#10151C",
} as const;

/** Success — "Cỏ" (grass green). Progress / correct. */
const success = {
  50: "#EAFBF0",
  100: "#CDF2DC",
  200: "#A1E4BE",
  300: "#6CCD97",
  400: "#3BAD6C",
  500: "#15803D", // main — 5.02:1 on white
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
  500: "#D32F2F", // main — 4.98:1 on white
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
  500: "#12718A", // main — 5.59:1 on white
  600: "#0F6076",
  700: "#0C5062",
  800: "#093C4A",
  900: "#062B36",
} as const;

export const hocVui: ThemeSkin = {
  ramps: { primary, accent, premium, neutral, success, error, info },

  semantic: {
    primary: {
      main: primary[600], // 5.17:1 on white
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
      main: success[500], // 5.02:1 on white
      light: success[300],
      dark: success[700],
      contrastText: "#FFFFFF",
    },
    warning: {
      main: premium[500], // 5.91:1 with dark text #2E2410
      light: premium[300],
      dark: premium[700],
      contrastText: "#2E2410",
    },
    error: {
      main: error[500], // 4.98:1 on white
      light: error[300],
      dark: error[700],
      contrastText: "#FFFFFF",
    },
    info: {
      main: info[500], // 5.59:1 on white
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
      pattern: "clouds", // "Mây trời" — vệt mây loang, sáng dần lên đỉnh trang
    },
    text: {
      primary: "#1C2530", // cool near-black ink — 15.48:1 on white
      secondary: neutral[600],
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

  // Cool navy-tinted elevation in light mode.
  shadowRgbLight: "20,30,50",

  shape: {
    ...DEFAULT_SHAPE,
    radiusScale: 1.5,
    buttonShape: "pill",
    inputStyle: "outlined",
    borderWidth: 0,
    shadowStyle: "cloud",
    surface: "raised",
    density: "airy",
    typeRatio: 1.25,
  },

  // Display: Comfortaa (round, playful — the kid-friendly voice, 100% Vietnamese).
  // Body: Nunito (rounded humanist, sustained reading). Mono shared with the host.
  fonts: {
    display:
      "var(--font-comfortaa), 'Comfortaa', var(--font-baloo2), 'Baloo 2', 'Nunito', system-ui, sans-serif",
    body: "var(--font-nunito), 'Nunito', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-plex-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
};
