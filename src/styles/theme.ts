// Adds `theme.vars` + channel tokens (mainChannel, paperChannel, …) to the
// theme types — the official augmentation for CSS-variables themes.
import type {} from "@mui/material/themeCssVarsAugmentation";
import { createTheme, type Shadows, type Theme } from "@mui/material/styles";

import { richColorVars } from "@/components/BlockEditor/richText/palette";
import { DEFAULT_BRAND_ID, getBrand } from "@/brands/registry";
import { getThemeSkin } from "@/themes/registry";
import type { ThemeSkin } from "@/themes/types";
import { fonts } from "./brand.config";
import { CHROME } from "./chrome";
import { semanticCssVars } from "./semantic";

interface TypographyVariant extends Record<string, string | number | undefined> {
  fontFamily: string;
  fontSize: string;
  fontWeight: number | string;
  lineHeight?: number;
}

interface TypographyConfig {
  fontFamily: string;
  fontWeightLight: number;
  fontWeightRegular: number;
  fontWeightMedium: number;
  fontWeightBold: number;
  h1: TypographyVariant;
  h2: TypographyVariant;
  h3: TypographyVariant;
  h4: TypographyVariant;
  h5: TypographyVariant;
  h6: TypographyVariant;
  body1: TypographyVariant;
  body2: TypographyVariant;
  body3: TypographyVariant;
  subtitle1: TypographyVariant;
  subtitle2: TypographyVariant;
  button: TypographyVariant;
  caption: TypographyVariant;
  caption1: TypographyVariant;
  caption2: TypographyVariant;
  caption3: TypographyVariant;
}

// ── Font families ────────────────────────────────────────────────────────────
// Loaded via next/font in src/app/layout.tsx, exposed as CSS variables so both
// MUI and plain CSS resolve the same self-hosted fonts. Every brand exposes the
// SAME variables (--font-display/body/mono) with its own families behind them
// (D-154), so the type scale below is brand-agnostic. Stacks (with VN-capable
// fallbacks) live on each brand config.
export const DISPLAY_FONT_FAMILY = fonts.display;
export const BODY_FONT_FAMILY = fonts.body;
export const MONO_FONT_FAMILY = fonts.mono;

// Back-compat aliases (older imports referenced these names).
export const MONT_FONT_FAMILY = BODY_FONT_FAMILY;
export const PLAYFAIR_FONT_FAMILY = DISPLAY_FONT_FAMILY;

function buildTypography(skin: ThemeSkin): TypographyConfig {
  const display = skin.fonts.display;
  const body = skin.fonts.body;
  const mono = skin.fonts.mono;
  return {
    fontFamily: body,
    fontWeightLight: 300,
    fontWeightRegular: 400,
    fontWeightMedium: 500,
    fontWeightBold: 700,

    // Display — serif/rounded display voice, h1–h4 ONLY per the "Nhà Nhỏ"
    // discipline: display faces lose crispness below ~22px, so h5/h6 hand over
    // to the body sans.
    h1: {
      fontFamily: display,
      fontSize: "var(--lh-h1, 2.75rem)", // 44px
      fontWeight: "var(--lh-heading-wt-1, 700)",
      lineHeight: 1.15,
      letterSpacing: "-0.015em",
    },
    h2: {
      fontFamily: display,
      fontSize: "var(--lh-h2, 2.125rem)", // 34px
      fontWeight: "var(--lh-heading-wt, 600)",
      lineHeight: 1.2,
      letterSpacing: "-0.01em",
    },
    h3: {
      fontFamily: display,
      fontSize: "var(--lh-h3, 1.6875rem)", // 27px
      fontWeight: "var(--lh-heading-wt, 600)",
      lineHeight: 1.25,
      letterSpacing: "-0.005em",
    },
    h4: {
      fontFamily: display,
      fontSize: "var(--lh-h4, 1.375rem)", // 22px
      fontWeight: "var(--lh-heading-wt, 600)",
      lineHeight: 1.3,
    },
    h5: {
      fontFamily: body,
      fontSize: "1.125rem", // 18px
      fontWeight: 700,
      lineHeight: 1.4,
    },
    h6: {
      fontFamily: body,
      fontSize: "1rem", // 16px
      fontWeight: 700,
      lineHeight: 1.5,
    },

    // Body — generous line-height for sustained reading. The body faces run
    // light at equal weight, so labels/buttons run 600–800.
    body1: {
      fontFamily: body,
      fontSize: "1.0625rem", // 17px — reading size for lessons
      fontWeight: 400,
      lineHeight: 1.75,
      letterSpacing: "0em",
    },
    body2: {
      fontFamily: body,
      fontSize: "0.9375rem", // 15px
      fontWeight: 400,
      lineHeight: 1.7,
      letterSpacing: "0em",
    },
    body3: {
      fontFamily: body,
      fontSize: "0.8125rem", // 13px
      fontWeight: 400,
      lineHeight: 1.6,
    },

    subtitle1: {
      fontFamily: body,
      fontSize: "1.0625rem", // 17px
      fontWeight: 600,
      lineHeight: 1.6,
    },

    // Bậc NHÃN TRƯỜNG (Đ-7 / D-384). Trước đây variant này không được khai nên
    // giá trị của nó là default MUI — tức nằm NGOÀI quyền điều khiển của skin.
    // Đo được bằng probe, chỉ hai thuộc tính thật sự lệch: fontWeight 500 (dù
    // 26/39 call site cưỡng chế 600 bằng `sx` ⇒ 600 là ý định thật của
    // codebase) và lineHeight 1.57. fontSize đã đúng 0.875rem và fontFamily đã
    // đúng font skin, nên khai lại đúng chúng để giá trị không nhảy.
    subtitle2: {
      fontFamily: body,
      fontSize: "0.875rem", // 14px
      fontWeight: 600,
      lineHeight: 1.5,
    },

    button: {
      fontFamily: body,
      fontSize: "0.9375rem",
      fontWeight: 700,
      lineHeight: 1.4,
      letterSpacing: "0.01em",
    },

    // Captions / labels.
    caption: {
      fontFamily: body,
      fontSize: "0.8125rem",
      fontWeight: 600,
      lineHeight: 1.4,
    },
    caption1: {
      fontFamily: body,
      fontSize: "0.8125rem",
      fontWeight: 700,
      lineHeight: 1.4,
      letterSpacing: "0.02em",
    },
    caption2: {
      fontFamily: body,
      fontSize: "0.6875rem", // 11px
      fontWeight: 600,
      lineHeight: 1.4,
      letterSpacing: "0.04em",
    },
    caption3: {
      fontFamily: mono, // data/IDs/eyebrows
      fontSize: "0.625rem", // 10px
      fontWeight: 500,
      lineHeight: 1.4,
      letterSpacing: "0.06em",
    },
  };
}

// ── Soft, brand-tinted elevation ─────────────────────────────────────────────
// MUI requires exactly 25 entries (index 0 = "none"). The tint comes from the
// `--lh-shadow-rgb` CSS variable (semantic.ts).
function buildShadows(strength = 1): Shadows {
  const base = (level: number) =>
    `0px ${level}px ${level * 2.2}px rgba(var(--lh-shadow-rgb),${((0.04 + level * 0.012) * strength).toFixed(3)}), ` +
    `0px ${Math.round(level / 2)}px ${level}px rgba(var(--lh-shadow-rgb),${((0.03 + level * 0.006) * strength).toFixed(3)})`;

  const shadows = ["none"];
  for (let i = 1; i < 25; i += 1) shadows.push(base(i));
  return shadows as Shadows;
}

// Merge the full brand ramp (50→900) into a semantic palette color so `sx`
// paths like `bgcolor: "primary.50"` / `success.50` / `neutral.100` resolve.
// MUI maps only main/light/dark/contrastText by default; an unresolved path is
// silently passed through as invalid CSS (the background just never renders).
// See audit UI-H1. Base fields win over ramp keys on any overlap.
function withRamp<T extends object>(base: T, ramp: Partial<Record<number, string>>): T {
  return { ...ramp, ...base };
}

function buildPalette(skin: ThemeSkin) {
  const c = skin.semantic;
  const { ramps } = skin;
  return {
    ...c,
    primary: withRamp(c.primary, ramps.primary),
    secondary: withRamp(c.secondary, ramps.accent),
    success: withRamp(c.success, ramps.success),
    error: withRamp(c.error, ramps.error),
    warning: withRamp(c.warning, ramps.premium),
    info: withRamp(c.info, ramps.info),
    // `neutral` is a custom palette color (not one of MUI's defaults) so the
    // many `neutral.50/100/…/900` sx references resolve to the brand grays.
    neutral: { ...ramps.neutral, main: ramps.neutral[500], contrastText: ramps.neutral[0] },
    table: c.table,
  };
}

// ── One theme per brand, MUI CSS-variables mode (D-154) ──────────────────────
// The app is light-only. Every palette value resolves to a CSS variable, so
// scoped runtime overrides (per-course accents) swap variables, not React trees.
//
// Brand is per REQUEST (host-resolved in the root layout), so a rendered page
// only ever contains one brand's theme — no `[data-brand]` scoping needed for
// MUI's own vars. Themes are memoized per brand id (module scope survives
// across requests within a server instance).
export function buildSkinTheme(skin: ThemeSkin): Theme {
  const shadows = buildShadows(skin.shape.shadowStrength);
  return createTheme({
    cssVariables: true,
    colorSchemes: {
      light: { palette: buildPalette(skin) },
    },
    typography: buildTypography(skin),
    shape: {
      borderRadius: Math.round(skin.shape.radius.md * skin.shape.radiusScale),
    },
    shadows,
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          // Editor rich-text palette (--rc-*, stored lesson bodies reference
          // them — docs/editor-rich-content.md A1) + the --lh-* semantic role
          // vars (semantic.ts).
          ":root": {
            ...richColorVars(),
            ...semanticCssVars(skin),
            // Active-skin font aliases (~40 components read these directly). Set
            // from the host skin at :root; re-scoped per subtree by skinCssVars.
            "--font-display": skin.fonts.display,
            "--font-body": skin.fonts.body,
            "--font-mono": skin.fonts.mono,
            "--lh-font-hand": "var(--font-hand), cursive",
            // ── Số đo khung làm việc v2 (spec 2026-11-14 §4) ────────────────────
            // Nguồn duy nhất là CHROME (chrome.ts): TS đọc hằng, CSS đọc biến.
            "--lh-rail-w": `${CHROME.railWidth}px`,
            "--lh-rail-w-collapsed": `${CHROME.railWidthCollapsed}px`,
            "--lh-topbar-h": `${CHROME.topbarHeight}px`,
            "--lh-control-h": `${CHROME.controlHeight}px`,
            "--lh-nav-row": `${CHROME.navRow}px`,
            "--lh-page-max": `${CHROME.pageMax}px`,
            "--lh-page-pad": `${CHROME.pagePad.xs}px`,
            // ── Hoa văn chừa cột nội dung (đợt 1 "Lề vở" — spec mục 9, D-433) ──
            // Dải giữa trong suốt = bề rộng trang tối đa + 2 × đệm lề, nên nó bám
            // đúng cột nội dung ở mọi bề rộng màn hình.
            // Lựa chọn của người dùng (D-354) và prefers-contrast: more vẫn giữ nguyên.
            "--lh-pattern-band": "calc(var(--lh-page-max) + 2 * var(--lh-page-pad))",
            "--lh-pattern-shift": "0px",
            // Chiều cao thanh tab cố định đáy điện thoại của học sinh (đợt 1 "Lề vở", D-433)
            "--lh-tabbar-h": "56px",
          },
          // Đệm lề đổi theo bề rộng (MUI md = 900px, lg = 1200px — CHROME.pagePad).
          "@media (min-width: 900px)": {
            ":root": { "--lh-page-pad": `${CHROME.pagePad.md}px` },
          },
          "@media (min-width: 1200px)": {
            ":root": { "--lh-page-pad": `${CHROME.pagePad.lg}px` },
          },
          // Dải hoa văn dịch nửa bề rộng rail: tâm dải trùng vùng nội dung.
          'body:has([data-rail="expanded"])': {
            "--lh-pattern-shift": `${CHROME.railWidth / 2}px`,
          },
          'body:has([data-rail="collapsed"])': {
            "--lh-pattern-shift": `${CHROME.railWidthCollapsed / 2}px`,
          },
          // Dưới md rail là drawer phủ lên nội dung ⇒ không dịch dải. Đặt SAU hai
          // luật trên, cùng độ đặc hiệu nên luôn thắng.
          "@media (max-width: 899.95px)": {
            "body:has([data-rail])": { "--lh-pattern-shift": "0px" },
          },
          // ── Token theo vai (đợt 1 "Lề vở" — spec mục 7, D-433) ──────────────
          '[data-mode="teach"]': {
            "--lh-row": "48px",
            "--lh-gap": "16px",
            "--lh-gutter": "32px",
          },
          '[data-mode="learn"]': {
            "--lh-row": "64px",
            "--lh-gap": "28px",
            "--lh-gutter": "40px",
          },
          body: {
            // Smooth font rendering for the webfonts.
            WebkitFontSmoothing: "antialiased",
            MozOsxFontSmoothing: "grayscale",
            // ── Hoa văn nền (D-354 pha 4) ────────────────────────────────────
            // TẦNG RIÊNG chồng lên nền phẳng, KHÔNG phải `background.default`
            // (token đó đang được dùng làm màu ở khay thả ClassificationField,
            // GroupField, DiscussionThread — spec §7.1).
            //   `fixed`          — khung cuộn thật là ClientWrapper chứ không
            //                      phải body, nên hoa văn phải neo vào viewport
            //                      mới đứng yên khi cuộn.
            //   `zIndex: -1`     — nằm dưới mọi nội dung nhưng vẫn TRÊN nền
            //                      canvas (nền của body được propagate lên
            //                      canvas vì <html> không có background).
            //   `pointerEvents`  — không bao giờ nuốt chuột.
            // Độ đậm là biến của NGƯỜI DÙNG, in ra <html> ở root layout; giá
            // trị dự phòng 0.55 để người dùng chưa đăng nhập vẫn thấy đúng "Nhạt".
            // Mask chừa cột nội dung (đợt 1 "Lề vở" — spec mục 9, D-433): hiện ở hai lề
            // (đen) và trong suốt ở dải giữa nội dung.
            "&::before": {
              content: '""',
              position: "fixed",
              inset: 0,
              zIndex: -1,
              pointerEvents: "none",
              backgroundImage: "var(--lh-page-pattern)",
              backgroundSize: "var(--lh-page-pattern-size)",
              backgroundRepeat: "repeat",
              opacity: "var(--lh-page-pattern-opacity, 0.55)",
              maskImage:
                "linear-gradient(to right, #000 0, #000 calc(50% + var(--lh-pattern-shift) - var(--lh-pattern-band) / 2), transparent calc(50% + var(--lh-pattern-shift) - var(--lh-pattern-band) / 2), transparent calc(50% + var(--lh-pattern-shift) + var(--lh-pattern-band) / 2), #000 calc(50% + var(--lh-pattern-shift) + var(--lh-pattern-band) / 2), #000 100%)",
              WebkitMaskImage:
                "linear-gradient(to right, #000 0, #000 calc(50% + var(--lh-pattern-shift) - var(--lh-pattern-band) / 2), transparent calc(50% + var(--lh-pattern-shift) - var(--lh-pattern-band) / 2), transparent calc(50% + var(--lh-pattern-shift) + var(--lh-pattern-band) / 2), #000 calc(50% + var(--lh-pattern-shift) + var(--lh-pattern-band) / 2), #000 100%)",
            },
          },
          // Người bật "tăng tương phản" ở HĐH thì hoa văn TẮT HẲN, bất kể họ đã
          // chọn gì (spec §7.4 ranh giới 2). `display:none` chứ không phải
          // `opacity:0` — một lớp fixed trong suốt vẫn là một lớp phải hợp thành.
          "@media (prefers-contrast: more)": {
            "body::before": { display: "none" },
          },
          // Đệm đáy app-scroll trên điện thoại để thanh tab đáy cố định không che footer (F2, D-433)
          "@media (max-width: 599.95px)": {
            'body:has([data-tabbar]) [data-testid="app-scroll"]': {
              paddingBottom: "var(--lh-tabbar-h)",
            },
          },
          // Visible, on-brand keyboard focus ring everywhere.
          "*:focus-visible": {
            outline: "2px solid var(--lh-action-primary)",
            outlineOffset: "2px",
          },
          "::selection": {
            background: "var(--lh-selection-bg)",
          },
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            textTransform: "none",
            borderRadius: "var(--lh-radius-btn)",
            fontWeight: 700, // rounded faces read solid at 700 — lighter than the old 800
            paddingInline: 18,
            variants: [
              {
                props: { size: "medium" },
                style: { paddingBlock: "calc(var(--lh-density, 1) * 6px)" },
              },
              {
                props: { variant: "outlined", size: "medium" },
                style: { paddingBlock: "calc(var(--lh-density, 1) * 5px)" },
              },
            ],
          },
          contained: {
            boxShadow: "var(--lh-shadow-btn)",
            "&:hover": { boxShadow: "var(--lh-shadow-btn)" },
          },
        },
      },
      // Round every outlined input/select/textarea to match the buttons/cards
      // (Playful-Editorial §6 forms). Global — no per-field edits.
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: "var(--lh-input-radius)",
            "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
              borderWidth: "var(--lh-input-bw-focus)",
            },
          },
          notchedOutline: {
            borderWidth: "var(--lh-input-bw)",
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: "var(--lh-radius-chip)", fontWeight: 600 },
        },
      },
      MuiFormLabel: {
        styleOverrides: {
          asterisk: {
            color: "var(--lh-feedback-error)",
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          rounded: { borderRadius: "var(--lh-radius-md)" },
        },
      },
      // Unified tooltip surface across the app: white panel with dark text,
      // driven by the --lh-tooltip-* vars. Supports rich HTML bodies
      // (links/bold) — see ModernHelpTooltip.
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: "var(--lh-tooltip-bg)",
            color: "var(--lh-tooltip-text)",
            border: "1px solid var(--lh-tooltip-border)",
            borderRadius: "var(--lh-radius-sm)",
            fontSize: "0.78rem",
            fontWeight: 500,
            lineHeight: 1.5,
            paddingInline: 10,
            paddingBlock: 7,
            maxWidth: 300,
            boxShadow: shadows[3],
            "& a": {
              color: "var(--mui-palette-info-main)",
              textDecoration: "underline",
              fontWeight: 600,
            },
            "& a:hover": { textDecoration: "none" },
            "& b, & strong": { fontWeight: 700 },
          },
          arrow: {
            color: "var(--lh-tooltip-bg)",
          },
        },
      },
    },
  });
}

const skinThemeCache = new Map<string, Theme>();

/** The MUI theme for a THEME id — memoized per id (unknown ids → default brand skin). */
export function createThemeSkin(themeId?: string | null): Theme {
  const key = String(themeId ?? "default");
  let theme = skinThemeCache.get(key);
  if (!theme) {
    theme = buildSkinTheme(getThemeSkin(themeId));
    skinThemeCache.set(key, theme);
  }
  return theme;
}

/** The MUI theme for a brand — now delegates to the brand's skin (brand id ===
 *  theme id for the two v1 brands). Unchanged signature for existing callers. */
export function createBrandTheme(brandId?: string | null): Theme {
  return createThemeSkin(getBrand(brandId).id);
}

// Back-compat: the default brand's theme (pre-D-154 import shape).
export const appTheme = createBrandTheme(DEFAULT_BRAND_ID);

declare module "@mui/material/styles" {
  // Custom surfaces carried by the semantic layer (semantic.ts).
  interface TypeBackground {
    body: string;
    header: string;
    footer: string;
  }
  interface Palette {
    table: {
      headerBg: string;
      headerText: string;
      rowBg: string;
    };
    neutral: Record<number, string> & { main: string; contrastText: string };
  }
  interface PaletteOptions {
    table?: {
      headerBg?: string;
      headerText?: string;
      rowBg?: string;
    };
    neutral?: Record<number, string> & { main: string; contrastText: string };
  }
}
