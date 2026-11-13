import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { getLogDir } from "@/lib/observability";
import type { LogLevelFilter } from "@/lib/observability/log-reader";
import { filterLogs, paginate, readLogLines } from "@/lib/observability/log-reader";
import type { LogLine } from "@/lib/observability/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseIsoDate(raw: string | null): Date | undefined {
  if (!raw) return undefined;
  const parsed = new Date(raw);
  return Number.isFinite(parsed.getTime()) ? parsed : undefined;
}

function logLineKey(line: LogLine): string {
  return `${line.ts}\0${line.source}\0${line.level}\0${line.msg}`;
}

// app.log and error.log are both already ordered newest → oldest, so a two-pointer merge is
// O(n) instead of O(n log n). Returns true when the app.log line must be emitted first.
function appLineIsNewer(
  appLine: LogLine,
  appTime: number,
  errorLine: LogLine,
  errorTime: number,
): boolean {
  if (Number.isFinite(appTime) && Number.isFinite(errorTime)) {
    if (appTime !== errorTime) return appTime > errorTime;
    return true; // Tie → app.log first.
  }
  // Unparseable ts on either side → string compare (larger string = newer); tie → app first.
  return errorLine.ts.localeCompare(appLine.ts) <= 0;
}

function mergeLogLines(appLines: LogLine[], errorLines: LogLine[]): LogLine[] {
  const appTimes = appLines.map((line) => Date.parse(line.ts));
  const errorTimes = errorLines.map((line) => Date.parse(line.ts));

  // The only legitimate duplicate is a warn line written to both files. Never drop app.log
  // lines, never drop error.log "error" lines, and never merge lines within the same file.
  const appWarnKeys = new Set<string>();
  for (const line of appLines) {
    if (line.level === "warn") appWarnKeys.add(logLineKey(line));
  }
  const isDuplicateErrorWarn = (line: LogLine): boolean =>
    line.level === "warn" && appWarnKeys.has(logLineKey(line));

  const merged: LogLine[] = [];
  let appIndex = 0;
  let errorIndex = 0;

  while (appIndex < appLines.length && errorIndex < errorLines.length) {
    const appLine = appLines[appIndex];
    const errorLine = errorLines[errorIndex];
    if (appLineIsNewer(appLine, appTimes[appIndex], errorLine, errorTimes[errorIndex])) {
      merged.push(appLine);
      appIndex += 1;
      continue;
    }
    errorIndex += 1;
    if (!isDuplicateErrorWarn(errorLine)) merged.push(errorLine);
  }

  while (appIndex < appLines.length) {
    merged.push(appLines[appIndex]);
    appIndex += 1;
  }

  while (errorIndex < errorLines.length) {
    const errorLine = errorLines[errorIndex];
    errorIndex += 1;
    if (!isDuplicateErrorWarn(errorLine)) merged.push(errorLine);
  }

  return merged;
}

// ─── GET /api/admin/health/logs ───────────────────────────────────────────────
// Read combined server logs (app.log + error.log) with filtering and cursor pagination. Admin-only.
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const logDir = getLogDir();
    const appLines = readLogLines(logDir, "app.log");
    const errorLines = readLogLines(logDir, "error.log");

    const uniqueLines = mergeLogLines(appLines, errorLines);

    const url = new URL(req.url);
    const rawLevel = url.searchParams.get("level")?.trim().toLowerCase();
    const level: LogLevelFilter =
      rawLevel === "all" || rawLevel === "info" || rawLevel === "warn" || rawLevel === "error"
        ? rawLevel
        : "info";

    const q = url.searchParams.get("q")?.trim() || undefined;
    const from = parseIsoDate(url.searchParams.get("from"));
    const to = parseIsoDate(url.searchParams.get("to"));

    const filtered = filterLogs(uniqueLines, { level, q, from, to });
    const cursor = url.searchParams.get("cursor");
    const { items, nextCursor } = paginate(filtered, cursor);

    return jsonOk({ items, nextCursor });
  } catch (error) {
    return handleApiError(error, "GET /api/admin/health/logs", req);
  }
}
