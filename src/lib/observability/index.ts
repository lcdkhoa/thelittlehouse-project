import "server-only";

import { errorFingerprint } from "./fingerprint";
import { createRotatingWriter } from "./log-file";
import type { LogFileName, RotatingWriter } from "./log-file";
import { LOG_LIMITS, maskEmails, redactFields, redactUrl, truncate } from "./redact";
import { requestMeta } from "./request-meta";
import type { ErrorContext, LogLine, LogSource } from "./types";

export type { ErrorContext, LogLevel, LogLine, LogSource } from "./types";

interface CachedWriter {
  dir: string;
  writer: RotatingWriter;
}

// Cache writer theo file; đổi LOG_DIR thì tạo lại
const writers = new Map<LogFileName, CachedWriter>();

export function getLogDir(): string | undefined {
  const raw = process.env.LOG_DIR;
  if (typeof raw !== "string") return undefined;
  const dir = raw.trim();
  return dir.length > 0 ? dir : undefined;
}

function getVersion(): string {
  const raw = process.env.NEXT_PUBLIC_APP_VERSION;
  return typeof raw === "string" && raw.length > 0 ? raw : "dev";
}

function getWriter(file: LogFileName): RotatingWriter | undefined {
  const dir = getLogDir();
  if (!dir) return undefined;
  const cached = writers.get(file);
  if (cached && cached.dir === dir) return cached.writer;
  const writer = createRotatingWriter({ dir, file });
  writers.set(file, { dir, writer });
  return writer;
}

function appendLine(file: LogFileName, line: string): boolean {
  try {
    const writer = getWriter(file);
    if (!writer) return false;
    return writer.write(line);
  } catch {
    return false;
  }
}

function serializeLine(line: LogLine): string {
  let json = JSON.stringify(line);
  if (Buffer.byteLength(json, "utf8") <= LOG_LIMITS.line) return json;
  const slim: LogLine = { ...line };
  delete slim.fields;
  if (slim.stack) slim.stack = truncate(slim.stack, Math.floor(LOG_LIMITS.stack / 2));
  if (slim.ua) slim.ua = truncate(slim.ua, 256);
  if (slim.msg) slim.msg = truncate(slim.msg, Math.floor(LOG_LIMITS.msg / 2));
  json = JSON.stringify(slim);
  if (Buffer.byteLength(json, "utf8") <= LOG_LIMITS.line) return json;
  const fallback: LogLine = {
    ts: line.ts,
    level: line.level,
    source: line.source,
    msg: truncate(line.msg, 256),
    version: line.version,
  };
  if (line.fp) fallback.fp = line.fp;
  if (line.route) fallback.route = line.route;
  if (typeof line.status === "number") fallback.status = line.status;
  return JSON.stringify(fallback);
}

interface ErrorInfo {
  name: string;
  message: string;
  stack?: string;
}

function safeStringify(value: unknown): string {
  try {
    const json = JSON.stringify(value);
    return typeof json === "string" ? json : String(value);
  } catch {
    return String(value);
  }
}

function toErrorInfo(error: unknown): ErrorInfo {
  if (error instanceof Error) {
    const info: ErrorInfo = { name: error.name || "Error", message: error.message || "" };
    if (typeof error.stack === "string") info.stack = error.stack;
    return info;
  }
  if (typeof error === "string") return { name: "Error", message: error };
  if (error === undefined || error === null) return { name: "Error", message: "Unknown error" };
  if (typeof error === "object") {
    const candidate = error as { name?: unknown; message?: unknown; stack?: unknown };
    const name =
      typeof candidate.name === "string" && candidate.name.length > 0 ? candidate.name : "Error";
    const message =
      typeof candidate.message === "string" && candidate.message.length > 0
        ? candidate.message
        : safeStringify(error);
    const info: ErrorInfo = { name, message };
    if (typeof candidate.stack === "string") info.stack = candidate.stack;
    return info;
  }
  return { name: "Error", message: String(error) };
}

function applyRequest(line: LogLine, ctx: ErrorContext): void {
  const req = ctx.req;
  if (!req) return;
  if (!line.method && req.method) line.method = req.method;
  try {
    const parsed = new URL(req.url);
    if (!line.url) line.url = maskEmails(redactUrl(`${parsed.pathname}${parsed.search}`));
  } catch {
    if (!line.url) line.url = maskEmails(redactUrl(String(req.url)));
  }
  if (!line.requestId) {
    const ray = req.headers.get("cf-ray");
    if (ray) line.requestId = ray;
  }
  if (!line.ua) {
    const ua = req.headers.get("user-agent");
    if (ua) line.ua = truncate(ua, 512);
  }

  const meta = requestMeta(req.headers);
  const fields: Record<string, unknown> = line.fields ?? {};
  const metaKeys = ["ip", "ipHash", "country", "referer", "nextAction", "rid"] as const;
  let fieldsChanged = false;
  for (const key of metaKeys) {
    if (meta[key] !== undefined && !(key in fields)) {
      fields[key] = meta[key];
      fieldsChanged = true;
    }
  }
  if (fieldsChanged) line.fields = fields;
}

export function reportError(error: unknown, ctx: ErrorContext): void {
  try {
    const info = toErrorInfo(error);
    const line: LogLine = {
      ts: new Date().toISOString(),
      level: ctx.level ?? "error",
      source: ctx.source,
      msg: truncate(maskEmails(info.message), LOG_LIMITS.msg),
      version: getVersion(),
    };
    if (ctx.route) line.route = ctx.route;
    if (ctx.method) line.method = ctx.method;
    if (typeof ctx.status === "number") line.status = ctx.status;
    if (ctx.userId) line.userId = ctx.userId;
    if (ctx.requestId) line.requestId = ctx.requestId;
    if (info.stack) line.stack = truncate(maskEmails(info.stack), LOG_LIMITS.stack);
    if (ctx.fields) line.fields = redactFields(ctx.fields);
    const fpInput: {
      source: LogSource;
      name: string;
      message: string;
      stack?: string;
      route?: string;
    } = {
      source: ctx.source,
      name: info.name,
      message: info.message,
    };
    if (info.stack) fpInput.stack = info.stack;
    if (ctx.route) fpInput.route = ctx.route;
    line.fp = errorFingerprint(fpInput);
    applyRequest(line, ctx);
    const json = serializeLine(line);
    appendLine("error.log", json);
    console.error(json);
  } catch {
    // nuốt mọi lỗi nội bộ, không ném ra ngoài
  }
}

export function logEvent(
  level: "info" | "warn",
  source: LogSource,
  msg: string,
  fields?: Record<string, unknown>,
): void {
  try {
    const line: LogLine = {
      ts: new Date().toISOString(),
      level,
      source,
      msg: truncate(maskEmails(msg), LOG_LIMITS.msg),
      version: getVersion(),
    };
    if (fields) line.fields = redactFields(fields);
    if (level === "warn") {
      line.fp = errorFingerprint({ source, name: "Warning", message: msg });
    }
    const json = serializeLine(line);
    appendLine("app.log", json);
    if (level === "warn") {
      appendLine("error.log", json);
      console.warn(json);
    } else {
      console.info(json);
    }
  } catch {
    // nuốt mọi lỗi nội bộ, không ném ra ngoài
  }
}
