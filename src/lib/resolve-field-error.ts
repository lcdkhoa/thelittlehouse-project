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

/** `errors.field.minOrderMin` — an i18n key path. */
const I18N_KEY_SHAPE = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/;
/** `DISCOUNT_IN_USE` — a DomainError code. */
const DOMAIN_CODE_SHAPE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

/**
 * Message for a caught failure whose text may have come from the server.
 *
 * `handleApiError` emits BOTH kinds of string, and they must be treated
 * differently:
 *  - machine tokens — i18n KEYS (`errors.validation`, since D-317) and
 *    `DomainError` CODES (`DISCOUNT_IN_USE`) — must never reach the screen;
 *  - real prose — `AuthError`, `RateLimitError`, `FeatureError` and Better Auth
 *    `APIError` all pass `error.message` straight through, and that text is
 *    written for the user ("Too many attempts, try again in 60s"). Replacing it
 *    with a generic fallback would DESTROY information.
 *
 * So: resolve a known key, swap an unknown key/code for the CALLER's contextual
 * message (it knows which action failed — better than a generic "Invalid data"),
 * and pass prose through untouched. Shape is checked before `t()` so prose does
 * not spam the missing-message warning in `translate()`.
 *
 * Stopgap for surfaces not yet retrofitted to `useFormErrors` (D-318/D-319,
 * phases 2–5).
 */
export function serverErrorText(t: Translator, raw: unknown, fallback: string): string {
  if (typeof raw !== "string" || raw === "") return fallback;
  // Prose meant for humans — keep it (this is the pre-D-317 behaviour).
  if (!I18N_KEY_SHAPE.test(raw) && !DOMAIN_CODE_SHAPE.test(raw)) return raw;
  const resolved = t(raw);
  return resolved === raw ? fallback : resolved;
}

/** `serverErrorText` for a caught rejection. A thrown non-Error (string, object)
 * keeps the pre-existing behaviour: show the caller's fallback, never String(err). */
export function serverErrorMessage(t: Translator, err: unknown, fallback: string): string {
  return serverErrorText(t, err instanceof Error ? err.message : undefined, fallback);
}
