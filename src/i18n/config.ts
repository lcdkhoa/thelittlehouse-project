// ─── i18n configuration ──────────────────────────────────────────────────────
// Lightweight, dependency-free i18n. Two languages, Vietnamese default. The
// active locale is stored in a cookie so it is readable on both the server
// (Server Components, route handlers) and the client (instant switching).

export const LOCALES = ["vi", "en"] as const;
export type Locale = (typeof LOCALES)[number];

/** Default language — Vietnamese. */
export const DEFAULT_LOCALE: Locale = "vi";

/** Cookie that holds the active locale (1-year persistence). */
export const LOCALE_COOKIE = "locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
