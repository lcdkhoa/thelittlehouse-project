/**
 * Sheet selection of the class gradebook export (spec 2026-11-24 §7).
 * Pure: no Prisma, no `server-only`, so the route and the workbook builder share it.
 */
export const EXPORT_SHEET_IDS = [
  "gradebook",
  "progress",
  "attempts",
  "video",
  "discussion",
  "catalog",
  "itemProgress",
  "quizAttempts",
  "quizQuestions",
  "submissions",
  "perItem",
] as const;

export type ExportSheetId = (typeof EXPORT_SHEET_IDS)[number];

/** A bare export = the five sheets teachers already had. */
export const DEFAULT_EXPORT_SHEETS: readonly ExportSheetId[] = [
  "gradebook",
  "progress",
  "attempts",
  "video",
  "discussion",
];

export function isExportSheetId(value: unknown): value is ExportSheetId {
  return typeof value === "string" && (EXPORT_SHEET_IDS as readonly string[]).includes(value);
}

/**
 * `null`/absent ⇒ the default five sheets. Otherwise a comma list: unknown ids are
 * dropped, duplicates collapse and the result follows `EXPORT_SHEET_IDS` order.
 * Nothing known survives ⇒ `null` (the route answers 400).
 */
export function parseSheetSelection(raw: string | null): ExportSheetId[] | null {
  if (raw == null) return [...DEFAULT_EXPORT_SHEETS];
  const requested = new Set(raw.split(",").map((part) => part.trim()));
  const picked = EXPORT_SHEET_IDS.filter((id) => requested.has(id));
  return picked.length > 0 ? picked : null;
}
