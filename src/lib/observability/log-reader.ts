import fs from "node:fs";
import path from "node:path";

import type { LogFileName } from "./log-file";
import type { LogLine, LogSource } from "./types";

const MAX_ROTATIONS = 5;
const HOUR_MS = 60 * 60 * 1000;
const DEFAULT_PAGE_SIZE = 200;

const VALID_LEVELS: readonly string[] = ["info", "warn", "error"];
const VALID_SOURCES: readonly string[] = [
  "api",
  "render",
  "cron",
  "email",
  "auth",
  "payment",
  "admin",
];

interface CacheEntry {
  key: string;
  lines: LogLine[];
}

// Cache theo đường dẫn tuyệt đối; khoá `${size}:${mtimeMs}`
const cache = new Map<string, CacheEntry>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function copyString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

// Dòng hỏng hoặc thiếu khoá bắt buộc thì bỏ
function parseLine(raw: string): LogLine | null {
  const text = raw.trim();
  if (text.length === 0) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  const { ts, level, source, msg } = value;
  if (typeof ts !== "string" || ts.length === 0) return null;
  if (typeof level !== "string" || !VALID_LEVELS.includes(level)) return null;
  if (typeof source !== "string" || !VALID_SOURCES.includes(source)) return null;
  if (typeof msg !== "string") return null;

  const line: LogLine = {
    ts,
    level: level as LogLine["level"],
    source: source as LogSource,
    msg,
    version: copyString(value.version) ?? "dev",
  };
  const fp = copyString(value.fp);
  if (fp) line.fp = fp;
  const route = copyString(value.route);
  if (route) line.route = route;
  const method = copyString(value.method);
  if (method) line.method = method;
  const url = copyString(value.url);
  if (url) line.url = url;
  if (typeof value.status === "number" && Number.isFinite(value.status)) {
    line.status = value.status;
  }
  const userId = copyString(value.userId);
  if (userId) line.userId = userId;
  const requestId = copyString(value.requestId);
  if (requestId) line.requestId = requestId;
  const ua = copyString(value.ua);
  if (ua) line.ua = ua;
  const stack = copyString(value.stack);
  if (stack) line.stack = stack;
  if (isRecord(value.fields)) line.fields = value.fields;
  return line;
}

// Đọc một file; dòng cuối là mới nhất nên duyệt ngược
function readFileNewestFirst(absPath: string): LogLine[] {
  let key: string;
  try {
    const stat = fs.statSync(/*turbopackIgnore: true*/ absPath);
    key = `${stat.size}:${stat.mtimeMs}`;
  } catch {
    cache.delete(absPath);
    return [];
  }
  const cached = cache.get(absPath);
  if (cached && cached.key === key) return cached.lines;

  const lines: LogLine[] = [];
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ absPath, "utf8");
    const parts = raw.split("\n");
    for (let index = parts.length - 1; index >= 0; index -= 1) {
      const parsed = parseLine(parts[index] ?? "");
      if (parsed) lines.push(parsed);
    }
  } catch {
    // file biến mất giữa chừng: coi như rỗng
  }
  cache.set(absPath, { key, lines });
  return lines;
}

export interface LogLinesWithMeta {
  lines: LogLine[];
  truncatedBefore: string | null;
}

// Mới → cũ: error.log, error.log.1 … error.log.5
export function readLogLinesWithMeta(dir: string | undefined, file: LogFileName): LogLinesWithMeta {
  if (!dir) return { lines: [], truncatedBefore: null };
  const base = path.resolve(/*turbopackIgnore: true*/ dir);
  const names: string[] = [file];
  for (let index = 1; index <= MAX_ROTATIONS; index += 1) {
    names.push(`${file}.${index}`);
  }

  const lines: LogLine[] = [];
  let oldestNewest: LogLine | undefined;
  for (const [index, name] of names.entries()) {
    const chunk = readFileNewestFirst(path.join(/*turbopackIgnore: true*/ base, name));
    if (index === names.length - 1) oldestNewest = chunk[0];
    for (const line of chunk) lines.push(line);
  }

  // ts của dòng mới nhất trong file xoay cũ nhất còn giữ; nhóm có firstSeen
  // tại hoặc trước mốc này có thể còn lần xuất hiện cũ hơn đã bị xoay mất.
  const truncatedBefore = oldestNewest ? oldestNewest.ts : null;
  return { lines, truncatedBefore };
}

export function readLogLines(dir: string | undefined, file: LogFileName): LogLine[] {
  return readLogLinesWithMeta(dir, file).lines;
}

export interface ErrorGroup {
  fp: string;
  source: LogSource;
  level: "error" | "warn";
  msg: string;
  route?: string;
  status?: number;
  count: number;
  firstSeen: string;
  lastSeen: string;
  firstSeenTruncated: boolean;
  latest: LogLine;
  hourly: number[];
}

interface GroupAcc {
  group: ErrorGroup;
  firstMs: number;
  lastMs: number;
  latestMs: number;
}

function timeOf(ts: string): number {
  const value = Date.parse(ts);
  return Number.isFinite(value) ? value : Number.NaN;
}

// Gộp theo fp; chỉ nhóm dòng có fp và level error|warn
export function groupErrors(
  lines: LogLine[],
  now: Date,
  opts?: { truncatedBefore?: string | null },
): ErrorGroup[] {
  const truncatedBefore = opts?.truncatedBefore ?? null;
  const nowMs = now.getTime();
  const accs = new Map<string, GroupAcc>();

  for (const line of lines) {
    if (!line.fp) continue;
    if (line.level !== "error" && line.level !== "warn") continue;
    const fp = line.fp;
    const tsMs = timeOf(line.ts);
    const finite = Number.isFinite(tsMs);

    let acc = accs.get(fp);
    if (!acc) {
      acc = {
        group: {
          fp,
          source: line.source,
          level: line.level,
          msg: line.msg,
          count: 0,
          firstSeen: line.ts,
          lastSeen: line.ts,
          firstSeenTruncated: false,
          latest: line,
          hourly: new Array<number>(24).fill(0),
        },
        firstMs: finite ? tsMs : Number.POSITIVE_INFINITY,
        lastMs: finite ? tsMs : Number.NEGATIVE_INFINITY,
        latestMs: finite ? tsMs : Number.NEGATIVE_INFINITY,
      };
      accs.set(fp, acc);
    }

    acc.group.count += 1;
    if (!finite) continue;

    if (tsMs < acc.firstMs) {
      acc.firstMs = tsMs;
      acc.group.firstSeen = line.ts;
    }
    if (tsMs > acc.lastMs) {
      acc.lastMs = tsMs;
      acc.group.lastSeen = line.ts;
    }
    if (tsMs >= acc.latestMs) {
      acc.latestMs = tsMs;
      acc.group.latest = line;
      acc.group.source = line.source;
      acc.group.level = line.level;
      acc.group.msg = line.msg;
      if (line.route) acc.group.route = line.route;
      else delete acc.group.route;
      if (typeof line.status === "number") acc.group.status = line.status;
      else delete acc.group.status;
    }

    const bucket = Math.floor((nowMs - tsMs) / HOUR_MS);
    if (bucket >= 0 && bucket < 24) {
      const slot = 23 - bucket;
      acc.group.hourly[slot] = (acc.group.hourly[slot] ?? 0) + 1;
    }
  }

  const cutoffMs = truncatedBefore !== null ? Date.parse(truncatedBefore) : Number.NaN;
  const hasCutoff = Number.isFinite(cutoffMs);

  const groups: ErrorGroup[] = [];
  for (const acc of accs.values()) {
    acc.group.firstSeenTruncated =
      truncatedBefore !== null &&
      (hasCutoff
        ? Number.isFinite(acc.firstMs) && acc.firstMs <= cutoffMs
        : acc.group.firstSeen === truncatedBefore);
    groups.push(acc.group);
  }
  groups.sort((a, b) => timeOf(b.lastSeen) - timeOf(a.lastSeen));
  return groups;
}

export type LogLevelFilter = "all" | "info" | "warn" | "error";

const LEVEL_RANK: Record<LogLine["level"], number> = { info: 0, warn: 1, error: 2 };
const FILTER_RANK: Record<LogLevelFilter, number> = { all: -1, info: 0, warn: 1, error: 2 };

// level: info = info+warn+error, warn = warn+error, error = error
export function filterLogs(
  lines: LogLine[],
  f: { level: LogLevelFilter; q?: string; from?: Date; to?: Date },
): LogLine[] {
  const minRank = FILTER_RANK[f.level] ?? -1;
  const q = typeof f.q === "string" ? f.q.trim().toLowerCase() : "";
  const fromMs = f.from ? f.from.getTime() : null;
  const toMs = f.to ? f.to.getTime() : null;

  return lines.filter((line) => {
    const rank = LEVEL_RANK[line.level] ?? 0;
    if (rank < minRank) return false;
    if (fromMs !== null || toMs !== null) {
      const tsMs = Date.parse(line.ts);
      if (!Number.isFinite(tsMs)) return false;
      if (fromMs !== null && tsMs < fromMs) return false;
      if (toMs !== null && tsMs > toMs) return false;
    }
    if (q.length > 0) {
      const haystack = [line.msg, line.route, line.requestId];
      const hit = haystack.some(
        (value) => typeof value === "string" && value.toLowerCase().includes(q),
      );
      if (!hit) return false;
    }
    return true;
  });
}

// cursor là offset dạng chuỗi; sai thì bắt đầu từ 0
export function paginate(
  lines: LogLine[],
  cursor: string | null,
  size = DEFAULT_PAGE_SIZE,
): { items: LogLine[]; nextCursor: string | null } {
  const limit = Number.isInteger(size) && size > 0 ? size : DEFAULT_PAGE_SIZE;
  let start = 0;
  if (typeof cursor === "string" && cursor.length > 0) {
    const parsed = Number(cursor);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= lines.length) start = parsed;
  }
  const items = lines.slice(start, start + limit);
  const next = start + items.length;
  return { items, nextCursor: next < lines.length ? String(next) : null };
}
