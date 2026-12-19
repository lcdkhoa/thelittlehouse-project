import type { SkinShape } from "@/brands/types";

export const DEFAULT_SHAPE: SkinShape = Object.freeze({
  radius: Object.freeze({
    xs: 8,
    sm: 12,
    md: 18,
    lg: 24,
    xl: 34,
    pill: 9999,
  }),
  text: Object.freeze({
    "2xs": "0.6875rem",
    xs: "0.75rem",
    sm: "0.8125rem",
    md: "0.875rem",
    base: "0.9375rem",
    lg: "1rem",
    xl: "1.125rem",
  }),
  shadowStrength: 1,
  radiusScale: 1,
  buttonShape: "radius",
  inputStyle: "outlined",
  borderWidth: 1,
  shadowStyle: "soft",
  surface: "outlined",
  density: "regular",
  typeRatio: 1.25,
});
