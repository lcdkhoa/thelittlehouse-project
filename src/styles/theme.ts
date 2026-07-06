// Adds `theme.vars` + channel tokens (mainChannel, paperChannel, …) to the
// theme types — the official augmentation for CSS-variables themes.
import type {} from "@mui/material/themeCssVarsAugmentation";
import { createTheme, type Shadows, type Theme } from "@mui/material/styles";

import { richColorVars } from "@/components/BlockEditor/richText/palette";
import { DEFAULT_BRAND_ID, getBrand } from "@/brands/registry";
import type { BrandConfig, BrandId } from "@/brands/types";
import { fonts, radius } from "./brand.config";
import { semanticCssVars } from "./semantic";

interface TypographyVariant extends Record<string, string | number | undefined> {
  fontFamily: string;
  fontSize: string;
  fontWeight: number;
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

function buildTypography(brand: BrandConfig): TypographyConfig {
  const display = brand.fonts.display;
  const body = brand.fonts.body;
  const mono = brand.fonts.mono;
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
      fontSize: "2.75rem", // 44px
      fontWeight: 700,
      lineHeight: 1.15,
      letterSpacing: "-0.015em",
    },
    h2: {
      fontFamily: display,
      fontSize: "2.125rem", // 34px
      fontWeight: 700,
      lineHeight: 1.2,
      letterSpacing: "-0.01em",
    },
    h3: {
      fontFamily: display,
      fontSize: "1.6875rem", // 27px
      fontWeight: 700,
      lineHeight: 1.25,
      letterSpacing: "-0.005em",
    },
    h4: {
      fontFamily: display,
      fontSize: "1.375rem", // 22px
      fontWeight: 600,
      lineHeight: 1.3,
    },
    h5: {
      fontFamily: body,
      fontSize: "1.125rem", // 18px
      fontWeight: 800,
      lineHeight: 1.4,
    },
    h6: {
      fontFamily: body,
      fontSize: "1rem", // 16px
      fontWeight: 800,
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

    button: {
      fontFamily: body,
      fontSize: "0.9375rem",
      fontWeight: 800,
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
// MUI requires exactly 25 entries (index 0 = "none"). The tint flips with the
// color scheme through the `--lh-shadow-rgb` CSS variable (semantic.ts):
// brand-tinted in light, plain black in dark. Dark surfaces separate mainly
// via borders, so a single alpha curve is acceptable for both schemes.
function buildShadows(): Shadows {
  const base = (level: number) =>
    `0px ${level}px ${level * 2.2}px rgba(var(--lh-shadow-rgb),${(0.04 + level * 0.012).toFixed(3)}), ` +
    `0px ${Math.round(level / 2)}px ${level}px rgba(var(--lh-shadow-rgb),${(0.03 + level * 0.006).toFixed(3)})`;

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

function buildPalette(brand: BrandConfig, mode: "light" | "dark") {
  const c = brand.semantic[mode];
  const { ramps } = brand;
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
// A theme carries both color schemes; the active scheme is selected by the
// `data-color-scheme` attribute on <html> (set by InitColorSchemeScript before
// hydration — no SSR flash — and toggled via useColorScheme). Every palette
// value resolves to a CSS variable, so switching modes never re-renders React.
//
// Brand is per REQUEST (host-resolved in the root layout), so a rendered page
// only ever contains one brand's theme — no `[data-brand]` scoping needed for
// MUI's own vars. Themes are memoized per brand id (module scope survives
// across requests within a server instance).
//
// IMPORTANT: `theme.palette.mode` no longer reflects the active scheme. In sx,
// use `theme.applyStyles("dark", {…})`; for logic, use `useTheme()` from
// `@/contexts/ThemeContext`.
function buildBrandTheme(brand: BrandConfig): Theme {
  return createTheme({
    cssVariables: { colorSchemeSelector: "data-color-scheme" },
    colorSchemes: {
      light: { palette: buildPalette(brand, "light") },
      dark: { palette: buildPalette(brand, "dark") },
    },
    typography: buildTypography(brand),
    shape: {
      borderRadius: radius.md, // 14px — soft, premium default
    },
    shadows: buildShadows(),
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          // Editor rich-text palette (--rc-*, stored lesson bodies reference
          // them — docs/editor-rich-content.md A1) + the --lh-* semantic role
          // vars (semantic.ts), emitted per scheme so they flip with the
          // attribute exactly like MUI's own vars.
          ":root": { ...richColorVars("light"), ...semanticCssVars(brand, "light") },
          '[data-color-scheme="dark"]': {
            ...richColorVars("dark"),
            ...semanticCssVars(brand, "dark"),
          },
          body: {
            // Smooth font rendering for the webfonts.
            WebkitFontSmoothing: "antialiased",
            MozOsxFontSmoothing: "grayscale",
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
            borderRadius: radius.sm, // 10px
            fontWeight: 800, // the rounded body faces need the heavier cut to feel solid
            paddingInline: 18,
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: { borderRadius: radius.xs, fontWeight: 600 }, // 6px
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
          rounded: { borderRadius: radius.md },
        },
      },
      // Unified tooltip surface across the app. Light: a near-black ink panel
      // with white text (classic tooltip). Dark: a lighter elevated panel with a
      // hairline border so it separates from the dark page instead of blending
      // in. Values flip via the --lh-tooltip-* vars. Supports rich HTML bodies
      // (links/bold) — see ModernHelpTooltip.
      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: "var(--lh-tooltip-bg)",
            color: "var(--lh-tooltip-text)",
            border: "1px solid var(--lh-tooltip-border)",
            borderRadius: radius.sm,
            fontSize: "0.78rem",
            fontWeight: 500,
            lineHeight: 1.5,
            paddingInline: 10,
            paddingBlock: 7,
            maxWidth: 300,
            boxShadow: buildShadows()[3],
            "& a": {
              color: "var(--mui-palette-info-light)",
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

const themeCache = new Map<BrandId, Theme>();

/** The MUI theme for a brand — memoized per brand id (unknown ids → default brand). */
export function createBrandTheme(brandId?: string | null): Theme {
  const brand = getBrand(brandId);
  let theme = themeCache.get(brand.id);
  if (!theme) {
    theme = buildBrandTheme(brand);
    themeCache.set(brand.id, theme);
  }
  return theme;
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
