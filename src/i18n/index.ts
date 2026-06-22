// ─── i18n core: catalog access + translation ─────────────────────────────────
// `vi` is the canonical catalog (its shape is the `Messages` type); `en` must
// match it (enforced at compile time). Translation looks up a dotted key and
// interpolates `{name}` placeholders.

import { en } from "./messages/en";
import { vi } from "./messages/vi";
import type { Locale } from "./config";

/** Canonical message shape — the Vietnamese catalog defines it. */
export type Messages = typeof vi;

const CATALOGS: Record<Locale, Messages> = { vi, en };

export function getMessages(locale: Locale): Messages {
  return CATALOGS[locale] ?? vi;
}

export type TranslateParams = Record<string, string | number>;

/** Translator bound to a catalog. Returns the key itself if not found. */
export type Translator = (key: string, params?: TranslateParams) => string;

function interpolate(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

export function translate(messages: Messages, key: string, params?: TranslateParams): string {
  const value = key.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object" && part in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, messages);

  if (typeof value === "string") return interpolate(value, params);

  if (process.env.NODE_ENV !== "production") {
    console.warn(`[i18n] missing message for key: ${key}`);
  }
  return key;
}

/** Build a translator for a locale. */
export function createTranslator(locale: Locale): Translator {
  const messages = getMessages(locale);
  return (key, params) => translate(messages, key, params);
}
