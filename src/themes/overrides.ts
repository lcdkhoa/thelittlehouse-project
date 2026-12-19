import { shapeCssVars, type ShapePatch } from "@/styles/shape";
import { getThemeSkin } from "./registry";

export const LEARN_LAYOUTS = ["shelf", "desk", "board"] as const;
export type LearnLayout = (typeof LEARN_LAYOUTS)[number];
export const DEFAULT_LEARN_LAYOUT: LearnLayout = "desk";

export type ThemeOverrides = ShapePatch & { learnLayout?: LearnLayout };

/** Extracts only the shape-token keys from `ThemeOverrides`; returns `null` when empty. */
export function shapePatchOf(o: ThemeOverrides | null | undefined): ShapePatch | null {
  if (!o) return null;
  const patch: ShapePatch = {};
  if (o.radiusScale !== undefined) patch.radiusScale = o.radiusScale;
  if (o.buttonShape !== undefined) patch.buttonShape = o.buttonShape;
  if (o.inputStyle !== undefined) patch.inputStyle = o.inputStyle;
  if (o.borderWidth !== undefined) patch.borderWidth = o.borderWidth;
  if (o.shadowStyle !== undefined) patch.shadowStyle = o.shadowStyle;
  if (o.surface !== undefined) patch.surface = o.surface;
  if (o.density !== undefined) patch.density = o.density;
  if (o.typeRatio !== undefined) patch.typeRatio = o.typeRatio;
  return Object.keys(patch).length > 0 ? patch : null;
}

/**
 * Computes inline CSS variables for a user's personal shape overrides.
 * Returns `{}` when the user is not entitled (`!canCustomize`) or has no shape keys.
 */
export function personalShapeStyle(
  skinId: string,
  o: ThemeOverrides | null | undefined,
  canCustomize: boolean,
): Record<string, string> {
  if (!canCustomize) return {};
  const patch = shapePatchOf(o);
  if (!patch) return {};
  return shapeCssVars(getThemeSkin(skinId), patch);
}

/** Resolves the user's `/my-learning` layout, falling back to `desk` when not entitled. */
export function learnLayoutOf(
  o: ThemeOverrides | null | undefined,
  canCustomize: boolean,
): LearnLayout {
  if (!canCustomize) return DEFAULT_LEARN_LAYOUT;
  return o?.learnLayout ?? DEFAULT_LEARN_LAYOUT;
}
