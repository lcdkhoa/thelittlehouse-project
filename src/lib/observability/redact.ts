export const LOG_LIMITS = { msg: 1024, stack: 8192, line: 16384 } as const;

// Khoá nhạy cảm trong query string: che khi tên khoá chứa từ khoá (giữ hành vi cũ)
const SENSITIVE_QUERY_KEY_RE =
  /(token|share|secret|key|code|state|signature|password|cookie|authorization)/i;
// Khoá query chỉ nhạy cảm khi tên khớp chính xác (không so khớp chuỗi con)
const EXACT_SENSITIVE_QUERY_KEYS = new Set(["req"]);

// Tham số redirect có thể mang URL lồng nhau; so khớp không phân biệt hoa thường
const REDIRECT_QUERY_KEYS = new Set([
  "next",
  "callbackurl",
  "redirect",
  "redirectto",
  "returnto",
  "newusercallbackurl",
  "errorcallbackurl",
]);

const MAX_REDIRECT_DEPTH = 2;

const TOKEN_PATH_PREFIXES = ["/api/auth/reset-password/", "/api/device-link/"];

// Khoá nhạy cảm của field log: che theo phân tích từng từ
const STRONG_SENSITIVE_WORDS = new Set([
  "token",
  "secret",
  "password",
  "passwd",
  "pwd",
  "signature",
  "sig",
  "cookie",
  "authorization",
  "otp",
  "apikey",
  "accesstoken",
  "refreshtoken",
  "privatekey",
  "secretkey",
  "clientsecret",
  "sharetoken",
  "idtoken",
  "setcookie",
  "signingkey",
  "webhooksecret",
  "resettoken",
  "sessiontoken",
  "authtoken",
  "newpassword",
  "oldpassword",
  "credential",
  "credentials",
  "share",
]);

const SENSITIVE_KEY_PREFIXES = new Set(["api", "secret", "private", "access", "signing"]);

const EMAIL_RE = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*(@|%40)([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

export function truncate(text: string, max: number): string {
  if (typeof text !== "string") return "";
  if (!Number.isFinite(max) || max <= 0) return "";
  if (text.length <= max) return text;
  return text.slice(0, max);
}

export function maskEmails(text: string): string {
  if (typeof text !== "string") return "";
  return text.replace(
    EMAIL_RE,
    (_match: string, first: string, separator: string, domain: string) => {
      return `${first}***${separator}${domain}`;
    },
  );
}

function isSensitiveQueryKey(key: string): boolean {
  return EXACT_SENSITIVE_QUERY_KEYS.has(key.toLowerCase()) || SENSITIVE_QUERY_KEY_RE.test(key);
}

function isRedirectQueryKey(key: string): boolean {
  return REDIRECT_QUERY_KEYS.has(key.toLowerCase());
}

function splitFieldKeyIntoWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[_\-.\s]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
}

function isSensitiveFieldKey(key: string): boolean {
  if (typeof key !== "string") return false;
  const words = splitFieldKeyIntoWords(key);
  if (words.length === 0) return false;

  // a) some word is in STRONG
  if (words.some((w) => STRONG_SENSITIVE_WORDS.has(w))) {
    return true;
  }

  // b) the word list is exactly ["key"] or exactly ["code"]
  if (words.length === 1 && (words[0] === "key" || words[0] === "code")) {
    return true;
  }

  // c) a word "key" is immediately preceded by "api", "secret", "private", "access" or "signing"
  for (let i = 1; i < words.length; i++) {
    if (words[i] === "key" && SENSITIVE_KEY_PREFIXES.has(words[i - 1])) {
      return true;
    }
  }

  return false;
}

function redactTokenPath(path: string): string {
  let result = path;
  for (const prefix of TOKEN_PATH_PREFIXES) {
    const startIndex = result.indexOf(prefix);
    if (startIndex === -1) continue;
    const tokenStart = startIndex + prefix.length;
    let tokenEnd = tokenStart;
    while (tokenEnd < result.length && result[tokenEnd] !== "/" && result[tokenEnd] !== "?") {
      tokenEnd++;
    }
    if (tokenEnd === tokenStart) continue;
    result = `${result.slice(0, tokenStart)}***${result.slice(tokenEnd)}`;
  }
  return result;
}

export function redactUrl(url: string): string {
  return redactUrlAtDepth(url, 0);
}

function redactUrlAtDepth(url: string, depth: number): string {
  if (typeof url !== "string" || url.length === 0) return "";
  const queryIndex = url.indexOf("?");
  const pathPart = queryIndex === -1 ? url : url.slice(0, queryIndex);
  const redactedPath = redactTokenPath(pathPart);
  if (queryIndex === -1) return redactedPath;
  const searchPart = url.slice(queryIndex + 1);
  if (searchPart.length === 0) return redactedPath;
  const pairs = searchPart.split("&").map((pair) => {
    const eq = pair.indexOf("=");
    if (eq === -1) return pair;
    const key = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    if (isRedirectQueryKey(key)) {
      if (depth >= MAX_REDIRECT_DEPTH) return `${key}=***`;
      let decoded: string;
      try {
        decoded = decodeURIComponent(value);
      } catch {
        return `${key}=***`;
      }
      const redactedNested = redactUrlAtDepth(decoded, depth + 1);
      // Giữ nguyên dạng không mã hoá để không đổi output cũ
      if (!value.includes("%")) return `${key}=${redactedNested}`;
      return `${key}=${encodeURIComponent(redactedNested)}`;
    }
    if (!isSensitiveQueryKey(key)) return pair;
    return `${key}=***`;
  });
  return `${redactedPath}?${pairs.join("&")}`;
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
