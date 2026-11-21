import "server-only";

import { createHmac } from "node:crypto";

import { truncate } from "./redact";

export type HeaderSource = Headers | Record<string, string | string[] | undefined>;

export interface RequestMeta {
  ip?: string;
  ipHash?: string;
  country?: string;
  ua?: string;
  referer?: string;
  contentType?: string;
  nextAction?: true;
  rid?: string;
}

const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV4_MAPPED_RE = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;

function maskIpv4(ip: string): string | undefined {
  const match = IPV4_RE.exec(ip);
  if (!match) return undefined;
  const octets = [match[1], match[2], match[3], match[4]].map((part) => Number(part));
  if (octets.some((octet) => octet > 255)) return undefined;
  return `${octets[0]}.${octets[1]}.${octets[2]}.0`;
}

function expandIpv6(ip: string): string[] | undefined {
  if (!/^[0-9a-f:]+$/.test(ip)) return undefined;
  const halves = ip.split("::");
  if (halves.length > 2) return undefined;
  let groups: string[];
  if (halves.length === 2) {
    const left = halves[0] ? halves[0].split(":") : [];
    const right = halves[1] ? halves[1].split(":") : [];
    const zeros = 8 - left.length - right.length;
    if (zeros < 1) return undefined;
    groups = [...left, ...Array<string>(zeros).fill("0"), ...right];
  } else {
    groups = ip.split(":");
    if (groups.length !== 8) return undefined;
  }
  const normalized: string[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return undefined;
    normalized.push(parseInt(group, 16).toString(16));
  }
  return normalized;
}

export function maskIp(ip: string): string | undefined {
  if (typeof ip !== "string") return undefined;
  const value = ip.trim().toLowerCase();
  if (value.length === 0) return undefined;
  const mapped = IPV4_MAPPED_RE.exec(value);
  if (mapped) return maskIpv4(mapped[1]);
  const ipv4 = maskIpv4(value);
  if (ipv4) return ipv4;
  const groups = expandIpv6(value);
  if (!groups || groups.length !== 8) return undefined;
  return `${groups.slice(0, 3).join(":")}::`;
}

interface CachedHashKey {
  secret: string;
  key: Buffer;
}

let cachedHashKey: CachedHashKey | undefined;

function getIpHashKey(secret: string): Buffer {
  if (cachedHashKey && cachedHashKey.secret === secret) return cachedHashKey.key;
  const key = createHmac("sha256", secret).update("log-ip").digest();
  cachedHashKey = { secret, key };
  return key;
}

export function hashIp(ip: string): string | undefined {
  if (typeof ip !== "string") return undefined;
  const value = ip.trim();
  if (value.length === 0) return undefined;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (typeof secret !== "string" || secret.trim().length === 0) return undefined;
  return createHmac("sha256", getIpHashKey(secret)).update(value).digest("hex").slice(0, 16);
}

export function headerValue(h: HeaderSource, name: string): string | undefined {
  if (typeof Headers !== "undefined" && h instanceof Headers) {
    const value = h.get(name);
    return value === null ? undefined : value;
  }
  const record = h as Record<string, string | string[] | undefined>;
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(record)) {
    if (key.toLowerCase() !== target) continue;
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value[0];
  }
  return undefined;
}

function firstForwardedFor(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const first = value.split(",")[0]?.trim();
  return first && first.length > 0 ? first : undefined;
}

export function requestMeta(h: HeaderSource): RequestMeta {
  const meta: RequestMeta = {};

  const cfIp = headerValue(h, "cf-connecting-ip");
  const forwardedIp = firstForwardedFor(headerValue(h, "x-forwarded-for"));
  const rawIp = cfIp && cfIp.trim().length > 0 ? cfIp.trim() : forwardedIp;
  if (rawIp) {
    const masked = maskIp(rawIp);
    if (masked) {
      meta.ip = masked;
      const hashed = hashIp(rawIp);
      if (hashed) meta.ipHash = hashed;
    }
  }

  const country = headerValue(h, "cf-ipcountry");
  if (country && /^[A-Z]{2}$/.test(country)) meta.country = country;

  const ua = headerValue(h, "user-agent");
  if (ua && ua.length > 0) meta.ua = truncate(ua, 256);

  const referer = headerValue(h, "referer");
  if (referer && referer.length > 0) {
    try {
      const origin = new URL(referer).origin;
      if (origin && origin !== "null") meta.referer = origin;
    } catch {
      // Referer không hợp lệ thì bỏ qua.
    }
  }

  const contentType = headerValue(h, "content-type");
  if (contentType && contentType.length > 0) {
    meta.contentType = truncate(contentType, 100);
  }

  if (headerValue(h, "next-action") !== undefined) meta.nextAction = true;

  const rid = headerValue(h, "x-lh-rid");
  if (rid && rid.length > 0) meta.rid = truncate(rid, 64);

  return meta;
}
