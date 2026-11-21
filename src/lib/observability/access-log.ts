import "server-only";

import { randomUUID } from "node:crypto";
import { Server } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";

import { getLogDir } from "./index";
import { createRotatingWriter } from "./log-file";
import type { RotatingWriter } from "./log-file";
import { LOG_LIMITS, maskEmails, redactUrl, truncate } from "./redact";
import { headerValue, requestMeta } from "./request-meta";
import type { HeaderSource } from "./request-meta";
import type { LogLevel, LogLine } from "./types";

export type AccessKind = "api" | "action" | "rsc" | "page";

export interface AccessUser {
  userId: string;
  role: string;
  impBy?: string;
}

export interface AccessLineInput {
  method: string;
  url: string;
  status: number;
  durMs: number;
  bytes?: number;
  aborted?: boolean;
  headers: HeaderSource;
  user?: AccessUser;
}

const INSTALLED_KEY = Symbol.for("lh.access.installed");
const ORIG_EMIT_KEY = Symbol.for("lh.access.origEmit");
const USERS_KEY = Symbol.for("lh.access.users");

const MAX_USERS = 10_000;
const MAX_WRITE_BYTES = 16384;
const ACCESS_MAX_BYTES = 20 * 1024 * 1024;
const ACCESS_MAX_FILES = 10;

type EmitFn = (this: unknown, event: string | symbol, ...args: unknown[]) => boolean;

type GlobalBag = Record<symbol, unknown>;

function bag(): GlobalBag {
  return globalThis as unknown as GlobalBag;
}

function readGlobal<T>(key: symbol): T | undefined {
  return bag()[key] as T | undefined;
}

function writeGlobal<T>(key: symbol, value: T): void {
  bag()[key] = value;
}

function dropGlobal(key: symbol): void {
  delete bag()[key];
}

function users(): Map<string, AccessUser> {
  const existing = readGlobal<Map<string, AccessUser>>(USERS_KEY);
  if (existing) return existing;
  const created = new Map<string, AccessUser>();
  writeGlobal(USERS_KEY, created);
  return created;
}

export function noteRequestUser(rid: string | null | undefined, info: AccessUser): void {
  try {
    if (!rid || typeof rid !== "string") return;
    if (!info || typeof info.userId !== "string") return;
    const map = users();
    if (map.size >= MAX_USERS) {
      const oldest = map.keys().next();
      if (!oldest.done) map.delete(oldest.value);
    }
    map.set(rid, {
      userId: info.userId,
      role: info.role,
      ...(typeof info.impBy === "string" && info.impBy.length > 0 ? { impBy: info.impBy } : {}),
    });
  } catch {
    // Bookkeeping must never throw into auth or the request path.
  }
}

const SKIP_PREFIXES = ["/_next/static/", "/_next/image", "/favicon"];

const SKIP_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".webp",
  ".ico",
  ".css",
  ".js",
  ".map",
  ".woff",
  ".woff2",
  ".ttf",
  ".txt",
  ".xml",
  ".webmanifest",
];

function pathWithoutQuery(url: string | undefined): string {
  if (typeof url !== "string" || url.length === 0) return "/";
  const queryAt = url.indexOf("?");
  return queryAt === -1 ? url : url.slice(0, queryAt);
}

export function shouldSkipPath(path: string): boolean {
  if (typeof path !== "string" || path.length === 0) return false;
  const clean = pathWithoutQuery(path);
  if (SKIP_PREFIXES.some((prefix) => clean.startsWith(prefix))) return true;
  if (clean === "/api/health" || clean.startsWith("/api/health?")) return true;
  if (clean.startsWith("/api/")) return false;
  const segment = clean.slice(clean.lastIndexOf("/") + 1).toLowerCase();
  return SKIP_EXTENSIONS.some((extension) => segment.endsWith(extension));
}

function getVersion(): string {
  const raw = process.env.NEXT_PUBLIC_APP_VERSION;
  return typeof raw === "string" && raw.length > 0 ? raw : "dev";
}

function resolveKind(path: string, headers: HeaderSource): AccessKind {
  if (path.startsWith("/api/")) return "api";
  if (headerValue(headers, "next-action") !== undefined) return "action";
  if (headerValue(headers, "rsc") === "1") return "rsc";
  return "page";
}

function resolveLevel(kind: AccessKind, status: number): LogLevel {
  if (status >= 500) return "warn";
  if (kind === "api" && status >= 400) return "warn";
  return "info";
}

export function buildAccessLine(input: AccessLineInput): LogLine & Record<string, unknown> {
  const method = typeof input.method === "string" && input.method.length > 0 ? input.method : "GET";
  const rawUrl = typeof input.url === "string" ? input.url : "";
  const path = pathWithoutQuery(rawUrl);
  const headers: HeaderSource = input.headers ?? {};
  const status = Number.isFinite(input.status) ? Math.round(input.status) : 0;
  const durMs = Number.isFinite(input.durMs) ? Math.round(input.durMs) : 0;
  const kind = resolveKind(path, headers);
  const meta = requestMeta(headers);

  const line: LogLine & Record<string, unknown> = {
    ts: new Date().toISOString(),
    level: resolveLevel(kind, status),
    source: "access",
    msg: truncate(`${method} ${maskEmails(redactUrl(path))}`, LOG_LIMITS.msg),
    version: getVersion(),
    method,
    url: truncate(maskEmails(redactUrl(rawUrl)), 1024),
    status,
    durMs,
    kind,
  };

  if (typeof input.bytes === "number" && Number.isFinite(input.bytes)) line.bytes = input.bytes;
  if (input.aborted === true) line.aborted = true;
  if (meta.rid) line.rid = meta.rid;
  const ray = headerValue(headers, "cf-ray");
  if (ray && ray.length > 0) line.requestId = ray;
  if (input.user && typeof input.user.userId === "string") {
    line.userId = input.user.userId;
    line.role = input.user.role;
    if (typeof input.user.impBy === "string" && input.user.impBy.length > 0)
      line.impBy = input.user.impBy;
  }
  if (meta.ip) line.ip = meta.ip;
  if (meta.ipHash) line.ipHash = meta.ipHash;
  if (meta.country) line.country = meta.country;
  if (meta.ua) line.ua = meta.ua;
  if (meta.referer) line.referer = meta.referer;
  if (meta.nextAction) line.nextAction = true;
  if (meta.contentType && method !== "GET" && method !== "HEAD") {
    line.contentType = meta.contentType;
  }
  return line;
}

let cachedWriter: { dir: string; writer: RotatingWriter } | undefined;

function accessWriter(): RotatingWriter | undefined {
  const dir = getLogDir();
  if (!dir) return undefined;
  if (cachedWriter && cachedWriter.dir === dir) return cachedWriter.writer;
  const writer = createRotatingWriter({
    dir,
    file: "access.log",
    maxBytes: ACCESS_MAX_BYTES,
    maxFiles: ACCESS_MAX_FILES,
  });
  cachedWriter = { dir, writer };
  return writer;
}

function writeLine(line: LogLine & Record<string, unknown>): void {
  try {
    if (process.env.ACCESS_LOG === "off") return;
    const writer = accessWriter();
    if (!writer) return;
    let json = JSON.stringify(line);
    if (Buffer.byteLength(json, "utf8") > MAX_WRITE_BYTES) {
      delete line["ua"];
      delete line["referer"];
      if (typeof line.url === "string") line.url = truncate(line.url, 256);
      json = JSON.stringify(line);
    }
    writer.write(json);
  } catch {
    // Logging must never write to the console or break the request.
  }
}

function onRequest(req: IncomingMessage, res: ServerResponse): void {
  const headers = req.headers;
  const ray = headerValue(headers, "cf-ray");
  const rid = typeof ray === "string" && ray.length > 0 ? ray : randomUUID();
  req.headers["x-lh-rid"] = rid;
  if (shouldSkipPath(pathWithoutQuery(req.url))) return;

  const start = process.hrtime.bigint();
  let done = false;

  const finish = (): void => {
    if (done) return;
    done = true;
    try {
      const map = users();
      const user = map.get(rid);
      map.delete(rid);
      const line = buildAccessLine({
        method: req.method ?? "GET",
        url: req.url ?? "/",
        status: res.statusCode,
        durMs: Math.round(Number(process.hrtime.bigint() - start) / 1_000_000),
        bytes: Number(res.getHeader("content-length")),
        headers,
        ...(user ? { user } : {}),
        ...(res.writableFinished ? {} : { aborted: true }),
      });
      writeLine(line);
    } catch {
      // Swallow: observability never breaks a response.
    }
  };

  res.once("finish", finish);
  res.once("close", finish);
}

export function installAccessLog(): void {
  try {
    if (readGlobal<boolean>(INSTALLED_KEY)) return;
    const proto = Server.prototype as unknown as { emit: EmitFn };
    const original = proto.emit;
    if (typeof original !== "function") return;
    writeGlobal(ORIG_EMIT_KEY, original);
    const patched: EmitFn = function patchedEmit(
      this: unknown,
      event: string | symbol,
      ...args: unknown[]
    ): boolean {
      if (event === "request") {
        const rawReq = args[0] as IncomingMessage | undefined;
        const rawRes = args[1] as ServerResponse | undefined;
        if (rawReq && rawRes) {
          try {
            onRequest(rawReq, rawRes);
          } catch {
            // never break the server
          }
        }
      }
      const forwarded = [event, ...args] as [string | symbol, ...unknown[]];
      return original.apply(this, forwarded);
    };
    proto.emit = patched;
    writeGlobal(INSTALLED_KEY, true);
  } catch {
    // Swallow: a failed patch leaves plain (unlogged) behaviour.
  }
}

export function uninstallAccessLog(): void {
  try {
    const original = readGlobal<EmitFn>(ORIG_EMIT_KEY);
    if (typeof original === "function") {
      (Server.prototype as unknown as { emit: EmitFn }).emit = original;
    }
  } catch {
    // Swallow: tests only.
  }
  dropGlobal(INSTALLED_KEY);
  dropGlobal(ORIG_EMIT_KEY);
}
