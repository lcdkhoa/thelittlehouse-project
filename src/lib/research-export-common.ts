import type ExcelJS from "exceljs";
import { applySheetStyling, formatDateTime, sanitizeExcelText } from "./classroom-excel";
import type { ResearchExportContext } from "./research-export-context";

/** Excel rejects a cell over 32 767 characters; keep a margin and cut with a suffix. */
export const CELL_MAX = 32_000;

const CUT_SUFFIX = "…(đã cắt)";

/** `"1.4 Kế hoạch tự học"` ⇒ code `1.4`, name `Kế hoạch tự học` (spec 2026-11-24 §7). */
const ITEM_CODE_RE = /^\s*(\d+(?:\.\d+)+)\s*[.:\-–]?\s*/;

export function splitItemCode(title: string): { code: string; name: string } {
  const text = title ?? "";
  const match = ITEM_CODE_RE.exec(text);
  if (!match?.[1]) return { code: "", name: text.trim() };
  return { code: match[1], name: text.slice(match[0].length).trim() };
}

/** A cell a teacher can re-save as CSV: sanitized, capped; `null` ⇒ an empty cell. */
export function textCell(value: string | null | undefined): string {
  const text = sanitizeExcelText(value ?? "");
  if (text.length <= CELL_MAX) return text;
  return `${text.slice(0, CELL_MAX - CUT_SUFFIX.length)}${CUT_SUFFIX}`;
}

/** `dd/mm/yyyy hh:mm` Vietnam time; `null` ⇒ an EMPTY cell (not "—"). */
export function timeCell(date: Date | null | undefined): string {
  return date ? formatDateTime(date) : "";
}

/** Exam attempts carry `startedAt`: submit time = startedAt + durationSeconds; else createdAt. */
export function quizSubmittedAt(attempt: {
  startedAt: Date | null;
  durationSeconds: number | null;
  createdAt: Date;
}): Date {
  if (attempt.startedAt && attempt.durationSeconds != null) {
    return new Date(attempt.startedAt.getTime() + attempt.durationSeconds * 1000);
  }
  return attempt.createdAt;
}

/** Columns A–E shared by every research sheet (spec 2026-11-24 §7). */
export function commonCells(
  ctx: ResearchExportContext,
  userId: string,
  unit: number,
): [string, string, string, string, number] {
  const code = ctx.codeByUser.get(userId) ?? "";
  const name = ctx.users.find((user) => user.id === userId)?.name ?? "";
  return [textCell(code), textCell(name), textCell(ctx.classTitle), ctx.k("valueHS"), unit];
}

export function addResearchSheet(
  wb: ExcelJS.Workbook,
  name: string,
  headers: string[],
): ExcelJS.Worksheet {
  const sheet = wb.addWorksheet(name);
  sheet.addRow(headers.map((header) => sanitizeExcelText(header)));
  return sheet;
}

/** Styling must run AFTER all rows: it sizes the columns from the written values. */
export function finishSheet(sheet: ExcelJS.Worksheet): void {
  applySheetStyling(sheet);
  sheet.views = [{ state: "frozen", ySplit: 1, xSplit: 2 }];
}

/** Promise pool: at most `limit` calls in flight, results in input order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  const entries = items.map((item, index) => ({ item, index }));
  const width = Math.max(1, Math.min(limit, entries.length));
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (cursor < entries.length) {
      const entry = entries[cursor++];
      if (!entry) return;
      results[entry.index] = await fn(entry.item, entry.index);
    }
  };
  await Promise.all(Array.from({ length: width }, () => worker()));
  return results;
}
