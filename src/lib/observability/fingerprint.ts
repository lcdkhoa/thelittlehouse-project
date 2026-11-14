import { createHash } from "node:crypto";

import type { LogSource } from "./types";

// Chuỗi trong nháy, uuid, id dài, số → token cố định
const QUOTED_RE = /"[^"]*"|'[^']*'|`[^`]*`/g;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const LONG_ID_RE = /\b[a-z0-9]{16,}\b/gi;
const NUMBER_RE = /\d+/g;

const APP_FRAME_RE = /src\/[\w./@-]+\.(?:tsx?|jsx?|mjs|cjs)/;

export function normalizeMessage(message: string): string {
  if (typeof message !== "string") return "";
  let out = message.replace(QUOTED_RE, '"…"');
  out = out.replace(UUID_RE, ":id");
  out = out.replace(LONG_ID_RE, ":id");
  out = out.replace(NUMBER_RE, ":num");
  return out.replace(/\s+/g, " ").trim();
}

export function firstAppFrame(stack: string | undefined): string | null {
  if (typeof stack !== "string" || stack.length === 0) return null;
  for (const rawLine of stack.split("\n")) {
    const line = rawLine.replace(/\\/g, "/").trim();
    if (!line.startsWith("at ")) continue;
    const body = line.slice(3).trim();
    if (body.includes("node_modules")) continue;
    const match = APP_FRAME_RE.exec(body);
    if (!match) continue;
    const file = match[0];
    const parenIndex = body.indexOf(" (");
    let name = parenIndex > 0 ? body.slice(0, parenIndex).trim() : "";
    if (!name || name.includes("/") || name.includes(".ts") || name.includes(".js")) {
      name = "anonymous";
    }
    return `${file}:${name}`;
  }
  return null;
}

export function errorFingerprint(input: {
  source: LogSource;
  name: string;
  message: string;
  stack?: string;
  route?: string;
}): string {
  const frame = firstAppFrame(input.stack);
  const name = typeof input.name === "string" && input.name ? input.name : "Error";
  const basis = [
    input.source,
    name,
    normalizeMessage(input.message),
    frame ?? input.route ?? "",
  ].join("|");
  return createHash("sha1").update(basis).digest("hex").slice(0, 16);
}
