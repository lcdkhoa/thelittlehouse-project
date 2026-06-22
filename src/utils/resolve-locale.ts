/** A field that may be a plain string or a localized `{ en, vi }` pair. */
export type LocalizedString = { en: string; vi?: string };

/**
 * Resolves a localized or plain string to the requested locale.
 * Safe to import in both Client and Server components.
 */
export function resolveLocale(
  field: LocalizedString | string | undefined,
  locale: "en" | "vi" = "en",
): string {
  if (!field) return "";
  if (typeof field === "string") return field;
  return field[locale] ?? field.en ?? "";
}
