export const LOG_LIMITS = { msg: 1024, stack: 8192, line: 16384 } as const;

// Khoá nhạy cảm trong query string: che khi tên khoá chứa từ khoá (giữ hành vi cũ)
const SENSITIVE_QUERY_KEY_RE =
  /(token|share|secret|key|code|signature|password|cookie|authorization)/i;

// Khoá nhạy cảm của field log: chỉ che khi tên khoá khớp chính xác sau khi chuẩn hoá
const SENSITIVE_FIELD_KEYS = new Set([
  "token",
  "accesstoken",
  "refreshtoken",
  "idtoken",
  "sharetoken",
  "share",
  "secret",
  "clientsecret",
  "apikey",
  "key",
  "secretkey",
  "privatekey",
  "code",
  "otp",
  "signature",
  "sig",
  "password",
  "passwd",
  "cookie",
  "setcookie",
  "authorization",
]);

const EMAIL_RE = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*(@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

export function truncate(text: string, max: number): string {
  if (typeof text !== "string") return "";
  if (!Number.isFinite(max) || max <= 0) return "";
  if (text.length <= max) return text;
  return text.slice(0, max);
}

export function maskEmails(text: string): string {
  if (typeof text !== "string") return "";
  return text.replace(EMAIL_RE, (_match: string, first: string, domain: string) => {
    return `${first}***${domain}`;
  });
}

function isSensitiveQueryKey(key: string): boolean {
  return SENSITIVE_QUERY_KEY_RE.test(key);
}

function normalizeFieldKey(key: string): string {
  return key.toLowerCase().replace(/[_-]/g, "");
}

function isSensitiveFieldKey(key: string): boolean {
  return SENSITIVE_FIELD_KEYS.has(normalizeFieldKey(key));
}

export function redactUrl(url: string): string {
  if (typeof url !== "string" || url.length === 0) return "";
  const queryIndex = url.indexOf("?");
  if (queryIndex === -1) return url;
  const pathPart = url.slice(0, queryIndex);
  const searchPart = url.slice(queryIndex + 1);
  if (searchPart.length === 0) return pathPart;
  const pairs = searchPart.split("&").map((pair) => {
    const eq = pair.indexOf("=");
    if (eq === -1) return pair;
    const key = pair.slice(0, eq);
    if (!isSensitiveQueryKey(key)) return pair;
    return `${key}=***`;
  });
  return `${pathPart}?${pairs.join("&")}`;
}

function redactValue(value: unknown, depth: number): unknown {
  if (typeof value === "string") return maskEmails(value);
  if (value === null || typeof value !== "object") return value;
  if (depth >= 3) return "[redacted]";
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = isSensitiveFieldKey(key) ? "***" : redactValue(item, depth + 1);
  }
  return out;
}

export function redactFields(fields: Record<string, unknown>): Record<string, unknown> {
  if (!fields || typeof fields !== "object") return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    out[key] = isSensitiveFieldKey(key) ? "***" : redactValue(value, 0);
  }
  return out;
}
