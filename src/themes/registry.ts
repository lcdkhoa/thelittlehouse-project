// ─── Theme registry + skin resolution (D-181) ────────────────────────────────
// The host brand's own skin is derived from its BrandConfig (no duplication);
// every other theme is a standalone file under ./skins. Adding a theme later =
// one entry here (+ its i18n name + fonts in the union at layout.tsx).
import { nhaNho } from "@/brands/nha-nho";
import { DEFAULT_BRAND_ID } from "@/brands/registry";
import type { BrandConfig } from "@/brands/types";
import { bangXanh } from "./skins/bang-xanh";
import { hocVui } from "./skins/hoc-vui";
import { hopMau } from "./skins/hop-mau";
import { mucTim } from "./skins/muc-tim";
import { tiaSang } from "./skins/tia-sang";
import type { ThemeId, ThemeMeta, ThemeSkin } from "./types";

const skinOf = (b: BrandConfig): ThemeSkin => ({
  ramps: b.ramps,
  semantic: b.semantic,
  shadowRgbLight: b.shadowRgbLight,
  fonts: b.fonts,
  shape: b.shape,
});

export const THEMES: Record<ThemeId, ThemeMeta> = {
  "nha-nho": { id: "nha-nho", nameKey: "themes.names.nha-nho", skin: skinOf(nhaNho) },
  // Id kept as `hoc-vui` on purpose — `User.themePreset` stores this string for
  // real users; renaming the id needs a DB migration (D-378).
  "hoc-vui": { id: "hoc-vui", nameKey: "themes.names.hoc-vui", skin: hocVui },
  "hop-mau": { id: "hop-mau", nameKey: "themes.names.hop-mau", skin: hopMau },
  "muc-tim": { id: "muc-tim", nameKey: "themes.names.muc-tim", skin: mucTim },
  "bang-xanh": { id: "bang-xanh", nameKey: "themes.names.bang-xanh", skin: bangXanh },
  "tia-sang": { id: "tia-sang", nameKey: "themes.names.tia-sang", skin: tiaSang },
};

export const THEME_IDS: ThemeId[] = [
  "nha-nho",
  "hoc-vui",
  "hop-mau",
  "muc-tim",
  "bang-xanh",
  "tia-sang",
];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && value in THEMES;
}

/** Skin by id; unknown/null → the default brand's skin. */
export function getThemeSkin(id?: string | null): ThemeSkin {
  return isThemeId(id) ? THEMES[id].skin : THEMES[DEFAULT_BRAND_ID as ThemeId].skin;
}

/** Authoritative resolver: theme skins are un-gated (D-356 §6.1). `canUse` retained in signature for compatibility. */
export function resolveSkinId(args: {
  themePreset: string | null | undefined;
  canUse?: boolean;
  hostBrandId: string;
}): string {
  const { themePreset, hostBrandId } = args;
  return isThemeId(themePreset) ? themePreset : hostBrandId;
}
