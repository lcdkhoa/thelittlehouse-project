import type { BrandConfig, SkinShape } from "@/brands/types";

export const BUTTON_SHAPES = ["radius", "pill"] as const;
export const INPUT_STYLES = ["outlined", "underline"] as const;
export const BORDER_WIDTHS = [0, 1, 2] as const;
export const SHADOW_STYLES = ["none", "crisp", "soft", "cloud", "hard"] as const;
export const SURFACES = ["raised", "outlined", "filled"] as const;
export const DENSITIES = ["compact", "regular", "airy"] as const;
export const TYPE_RATIOS = [1.2, 1.25, 1.333] as const;

export const RADIUS_SCALE_MIN = 0;
export const RADIUS_SCALE_MAX = 2;
export const RADIUS_SCALE_STEP = 0.05;

export type ButtonShape = (typeof BUTTON_SHAPES)[number];
export type InputStyle = (typeof INPUT_STYLES)[number];
export type BorderWidth = (typeof BORDER_WIDTHS)[number];
export type ShadowStyle = (typeof SHADOW_STYLES)[number];
export type Surface = (typeof SURFACES)[number];
export type Density = (typeof DENSITIES)[number];
export type TypeRatio = (typeof TYPE_RATIOS)[number];

export type ShapeTokens = {
  radiusScale: number;
  buttonShape: ButtonShape;
  inputStyle: InputStyle;
  borderWidth: BorderWidth;
  shadowStyle: ShadowStyle;
  surface: Surface;
  density: Density;
  typeRatio: TypeRatio;
};

export type ShapePatch = Partial<ShapeTokens>;
export type ShapeSource = Pick<BrandConfig, "shape" | "semantic" | "ramps" | "shadowRgbLight">;

const DENSITY_MAP: Record<Density, string> = {
  compact: "0.75",
  regular: "1",
  airy: "1.35",
};

const TYPE_SCALES: Record<TypeRatio, readonly [string, string, string, string]> = {
  1.2: ["2.375rem", "2rem", "1.625rem", "1.375rem"],
  1.25: ["2.75rem", "2.125rem", "1.6875rem", "1.375rem"],
  1.333: ["3.25rem", "2.4375rem", "1.8125rem", "1.375rem"],
};

export const SHAPE_VAR_NAMES: readonly string[] = Object.freeze([
  "--mui-shape-borderRadius",
  "--lh-radius-xs",
  "--lh-radius-sm",
  "--lh-radius-md",
  "--lh-radius-lg",
  "--lh-radius-xl",
  "--lh-radius-pill",
  "--lh-radius-btn",
  "--lh-radius-chip",
  "--lh-input-radius",
  "--lh-input-bw",
  "--lh-input-bw-focus",
  "--lh-card-border-w",
  "--lh-card-border-c",
  "--lh-card-shadow",
  "--lh-card-bg",
  "--lh-shadow-btn",
  "--lh-density",
  "--lh-h1",
  "--lh-h2",
  "--lh-h3",
  "--lh-h4",
  "--lh-heading-wt-1",
  "--lh-heading-wt",
]);

/** Merges a sparse `ShapePatch` over a base `SkinShape`, ignoring `undefined` fields. */
export function resolveShape(base: SkinShape, patch?: ShapePatch | null): SkinShape {
  if (!patch) return base;
  return {
    ...base,
    radiusScale: patch.radiusScale ?? base.radiusScale,
    buttonShape: patch.buttonShape ?? base.buttonShape,
    inputStyle: patch.inputStyle ?? base.inputStyle,
    borderWidth: patch.borderWidth ?? base.borderWidth,
    shadowStyle: patch.shadowStyle ?? base.shadowStyle,
    surface: patch.surface ?? base.surface,
    density: patch.density ?? base.density,
    typeRatio: patch.typeRatio ?? base.typeRatio,
  };
}

function buildShadowValue(style: ShadowStyle, rgb: string, ink: string): string {
  switch (style) {
    case "none":
      return "none";
    case "crisp":
      return `0 1px 2px rgba(${rgb},0.14), 0 0 0 1px rgba(${rgb},0.04)`;
    case "soft":
      return `0 2px 4px rgba(${rgb},0.05), 0 8px 24px rgba(${rgb},0.09)`;
    case "cloud":
      return `0 14px 40px rgba(${rgb},0.13)`;
    case "hard":
      return `3px 3px 0 ${ink}`;
  }
}

/** Projects a skin's `shape` (plus an optional sparse patch) into CSS variables. */
export function shapeCssVars(skin: ShapeSource, patch?: ShapePatch | null): Record<string, string> {
  const s = resolveShape(skin.shape, patch);
  const scale = s.radiusScale;
  const r = {
    xs: Math.round(s.radius.xs * scale),
    sm: Math.round(s.radius.sm * scale),
    md: Math.round(s.radius.md * scale),
    lg: Math.round(s.radius.lg * scale),
    xl: Math.round(s.radius.xl * scale),
  };

  const line = skin.semantic.divider;
  const ink = skin.ramps.neutral[900];
  const rgb = skin.shadowRgbLight;
  const bw = s.borderWidth;

  const cardBorderW = s.surface === "outlined" ? Math.max(1, bw) : bw;
  const cardBorderC =
    bw === 0
      ? s.surface === "outlined"
        ? line
        : "transparent"
      : bw === 2 || s.shadowStyle === "hard"
        ? ink
        : line;

  const [h1, h2, h3, h4] = TYPE_SCALES[s.typeRatio];
  const isHeavyHeading = s.typeRatio === 1.333;

  return {
    "--mui-shape-borderRadius": `${r.md}px`,
    "--lh-radius-xs": `${r.xs}px`,
    "--lh-radius-sm": `${r.sm}px`,
    "--lh-radius-md": `${r.md}px`,
    "--lh-radius-lg": `${r.lg}px`,
    "--lh-radius-xl": `${r.xl}px`,
    "--lh-radius-pill": "9999px",
    "--lh-radius-btn": s.buttonShape === "pill" ? "9999px" : `${r.sm}px`,
    "--lh-radius-chip": s.buttonShape === "pill" ? "9999px" : `${r.xs}px`,
    "--lh-input-radius": s.inputStyle === "underline" ? "0px" : `${r.sm}px`,
    "--lh-input-bw": s.inputStyle === "underline" ? "0 0 1px 0" : "1px",
    "--lh-input-bw-focus": s.inputStyle === "underline" ? "0 0 2px 0" : "2px",
    "--lh-card-border-w": `${cardBorderW}px`,
    "--lh-card-border-c": cardBorderC,
    "--lh-card-shadow": s.surface === "raised" ? buildShadowValue(s.shadowStyle, rgb, ink) : "none",
    "--lh-card-bg":
      s.surface === "filled" ? skin.semantic.background.body : skin.semantic.background.paper,
    "--lh-shadow-btn": s.shadowStyle === "hard" ? `2px 2px 0 ${ink}` : "none",
    "--lh-density": DENSITY_MAP[s.density],
    "--lh-h1": h1,
    "--lh-h2": h2,
    "--lh-h3": h3,
    "--lh-h4": h4,
    "--lh-heading-wt-1": isHeavyHeading ? "800" : "700",
    "--lh-heading-wt": isHeavyHeading ? "700" : "600",
  };
}
