// ─── Theme registry + skin resolution (D-181) ────────────────────────────────
// v1 themes reuse the two brands' skin data (no duplication). Adding a theme
// later = one entry here (+ its i18n name + fonts in the union at layout.tsx).
import { hocVui } from "@/brands/hoc-vui";
import { nhaNho } from "@/brands/nha-nho";
import { DEFAULT_BRAND_ID } from "@/brands/registry";
import type { BrandConfig } from "@/brands/types";
import type { ThemeId, ThemeMeta, ThemeSkin } from "./types";

const skinOf = (b: BrandConfig): ThemeSkin => ({
  ramps: b.ramps,
  semantic: b.semantic,
  shadowRgbLight: b.shadowRgbLight,
  fonts: b.fonts,
});

export const THEMES: Record<ThemeId, ThemeMeta> = {
  "nha-nho": { id: "nha-nho", nameKey: "themes.names.nha-nho", skin: skinOf(nhaNho) },
  "hoc-vui": { id: "hoc-vui", nameKey: "themes.names.hoc-vui", skin: skinOf(hocVui) },
};

export const THEME_IDS: ThemeId[] = ["nha-nho", "hoc-vui"];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && value in THEMES;
}

/** Skin by id; unknown/null → the default brand's skin. */
export function getThemeSkin(id?: string | null): ThemeSkin {
  return isThemeId(id) ? THEMES[id].skin : THEMES[DEFAULT_BRAND_ID as ThemeId].skin;
}

/** Authoritative resolver: the chosen theme only wins when the tier may use it. */
export function resolveSkinId(args: {
  themePreset: string | null | undefined;
  canUse: boolean;
  hostBrandId: string;
}): string {
  const { themePreset, canUse, hostBrandId } = args;
  return isThemeId(themePreset) && canUse ? themePreset : hostBrandId;
}
