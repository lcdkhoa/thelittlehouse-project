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

// ─── GET /api/admin/health/logs ───────────────────────────────────────────────
// Read combined server logs (app.log + error.log) with filtering and cursor pagination. Admin-only.
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const logDir = getLogDir();
    const appLines = readLogLines(logDir, "app.log");
    const errorLines = readLogLines(logDir, "error.log");

    const combined = [...appLines, ...errorLines];
    combined.sort((a, b) => {
      const aTime = Date.parse(a.ts);
      const bTime = Date.parse(b.ts);
      if (Number.isFinite(aTime) && Number.isFinite(bTime)) {
        return bTime - aTime;
      }
      return b.ts.localeCompare(a.ts);
    });

    // Remove duplicates (e.g. warn lines logged to both app.log and error.log)
    const seen = new Set<string>();
    const uniqueLines: LogLine[] = [];
    for (const line of combined) {
      const key = `${line.ts}\0${line.source}\0${line.level}\0${line.msg}`;
      if (!seen.has(key)) {
        seen.add(key);
        uniqueLines.push(line);
      }
    }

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
