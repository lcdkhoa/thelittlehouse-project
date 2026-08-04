import type { Translator } from "@/i18n";

/** `errors.field.minOrderMin` — an i18n key path. */
const I18N_KEY_SHAPE = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/;
/** `DISCOUNT_IN_USE` — a DomainError code. */
const DOMAIN_CODE_SHAPE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

/**
 * Resolve the token a tier-1 error carries into text for the field's helper line.
 * translate() returns the key itself when the message is missing
 * (src/i18n/index.ts) — never show that raw token in the UI; fall back to
 * errors.validation.
 *
 * The token is usually an `errors.field.*` key (what the zod schemas emit), but a
 * `DomainError` thrown with a `field` puts its CODE here instead — handleApiError
 * forwards `error.message`, which for a DomainError IS the code. Those resolve
 * through `errors.domain.<CODE>`, the same namespace `serverErrorText` uses
 * (D-323); without it every such code painted the field with the generic
 * "Invalid data" and discarded the one distinction the server sent.
 */
export function resolveFieldError(t: Translator, key: string): string {
  const lookup = DOMAIN_CODE_SHAPE.test(key) ? `errors.domain.${key}` : key;
  const resolved = t(lookup);
  return resolved === lookup ? t("errors.validation") : resolved;
}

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
 * A `DomainError` CODE resolves through `errors.domain.<CODE>` (D-323). Codes
 * are not key paths, so they are looked up in that namespace and NOT as a bare
 * top-level key — one lookup, one possible warning. Until D-323 every code fell
 * through to the caller's fallback, which flattened distinct causes into one
 * sentence: a learner blocked by `CLASS_FULL` and one holding someone else's
 * invite (`CLASS_INVITE_NOT_YOURS`) read the same thing. A surface that needs
 * its OWN wording for a code still maps it itself (the owner-transfer dialog
 * does this under `teach.*.transfer.errors.<CODE>`) — this is the default, not
 * a monopoly.
 *
 * Stopgap for surfaces not yet retrofitted to `useFormErrors` (D-318/D-319,
 * phases 2–5).
 */
export function serverErrorText(t: Translator, raw: unknown, fallback: string): string {
  if (typeof raw !== "string" || raw === "") return fallback;
  if (DOMAIN_CODE_SHAPE.test(raw)) {
    const key = `errors.domain.${raw}`;
    const resolved = t(key);
    return resolved === key ? fallback : resolved;
  }
  // Prose meant for humans — keep it (this is the pre-D-317 behaviour).
  if (!I18N_KEY_SHAPE.test(raw)) return raw;
  const resolved = t(raw);
  return resolved === raw ? fallback : resolved;
}

/** `serverErrorText` for a caught rejection. A thrown non-Error (string, object)
 * keeps the pre-existing behaviour: show the caller's fallback, never String(err). */
export function serverErrorMessage(t: Translator, err: unknown, fallback: string): string {
  return serverErrorText(t, err instanceof Error ? err.message : undefined, fallback);
}
