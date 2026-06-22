import type { LocalizedString } from "@/utils/get-learning-post";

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
