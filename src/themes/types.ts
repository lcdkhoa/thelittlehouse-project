// ─── Theme skin — the visual-only subset of a brand (D-181) ───────────────────
// A "theme" is a swappable SKIN (color + font + shadow + shape), decoupled from
// host-resolved brand IDENTITY (name/logo/billing — src/brands). Client-safe.
import type { BrandConfig } from "@/brands/types";

/**
 * `nha-nho` mirrors the host brand's own skin; the rest are standalone files in
 * `./skins`. `hoc-vui` ("Trời xanh") was a brand until D-378 — only its visual
 * layer survives, and the id string is frozen because `User.themePreset` stores it.
 */
export type ThemeId = "nha-nho" | "hoc-vui" | "hop-mau" | "muc-tim" | "bang-xanh" | "tia-sang";

/** Only the fields the MUI theme + CSS-var layer read — never identity fields. */
export type ThemeSkin = Pick<
  BrandConfig,
  "ramps" | "semantic" | "shadowRgbLight" | "fonts" | "shape"
>;

export interface ThemeMeta {
  id: ThemeId;
  /** i18n key for the SHORT display name (e.g. "Nhà nhỏ"), distinct from siteName. */
  nameKey: string;
  skin: ThemeSkin;
}
