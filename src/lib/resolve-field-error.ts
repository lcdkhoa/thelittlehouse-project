import type { Translator } from "@/i18n";

/**
 * Resolve an i18n key for a form-field / form-banner error. translate() returns
 * the key itself when the message is missing (src/i18n/index.ts) — never show
 * that raw key in the UI; fall back to errors.validation.
 */
export function resolveFieldError(t: Translator, key: string): string {
  const resolved = t(key);
  return resolved === key ? t("errors.validation") : resolved;
}
