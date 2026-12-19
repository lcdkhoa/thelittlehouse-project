"use client";

import { useEffect } from "react";
import { useBrand } from "@/brands/BrandContext";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { SHAPE_VAR_NAMES } from "@/styles/shape";
import { personalShapeStyle } from "./overrides";
import { resolveSkinId } from "./registry";
import { useThemePreference } from "./ThemePreferenceContext";

/**
 * Applies the signed-in user's personal shape overrides as inline CSS variables
 * on `<html>` (mirroring `PagePatternVars` for D-360).
 * First clears every `SHAPE_VAR_NAMES` key so Restore / downgrade leaves no stale
 * inline variable behind, then writes `personalShapeStyle(...)` when allowed.
 */
export default function ShapeOverrideVars() {
  const brand = useBrand();
  const { themePreset, themeOverrides } = useThemePreference();
  const { allowed } = useFeature(FEATURES.CUSTOMIZE_APPEARANCE);

  const skinId = resolveSkinId({ themePreset, hostBrandId: brand.id });

  useEffect(() => {
    const rootStyle = document.documentElement.style;
    for (const name of SHAPE_VAR_NAMES) {
      rootStyle.removeProperty(name);
    }
    const vars = personalShapeStyle(skinId, themeOverrides, allowed);
    for (const [name, value] of Object.entries(vars)) {
      rootStyle.setProperty(name, value);
    }
  }, [skinId, themeOverrides, allowed]);

  return null;
}
