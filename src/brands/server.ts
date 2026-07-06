// ─── Server-side brand resolution (D-154) ────────────────────────────────────
import "server-only";

import { headers } from "next/headers";
import { getBrand, resolveBrandIdFromHost } from "./registry";
import type { BrandConfig } from "./types";

/**
 * The brand serving the current request, resolved from the Host header
 * (x-forwarded-host wins on Vercel custom domains). Reading headers() opts the
 * caller into dynamic rendering — the root layout already is (session read).
 *
 * Works in pages, layouts AND route handlers (API routes bypass proxy.ts, so
 * resolution deliberately lives here rather than in middleware).
 */
export async function getRequestBrand(): Promise<BrandConfig> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return getBrand(resolveBrandIdFromHost(host));
}

/**
 * Brand + canonical origin for the current request. `origin` is non-null ONLY
 * when the request host is claimed by a non-default brand's allowlist — the
 * hook auth emails use to point their links at the brand domain the user is
 * actually on. Unclaimed hosts (previews, localhost, the default domain) keep
 * Better Auth's baseURL links, so a spoofed Host header can never inject an
 * arbitrary origin into an email.
 */
export async function getRequestBrandOrigin(): Promise<{
  brand: BrandConfig;
  origin: string | null;
}> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const brand = getBrand(resolveBrandIdFromHost(host));
  if (!host || brand.hostnames.length === 0) return { brand, origin: null };
  const proto = h.get("x-forwarded-proto") ?? "https";
  return { brand, origin: `${proto}://${host}` };
}

/** Swap the origin of an absolute URL (path/query/hash preserved). */
export function withOrigin(url: string, origin: string | null): string {
  if (!origin) return url;
  try {
    const u = new URL(url);
    const o = new URL(origin);
    u.protocol = o.protocol;
    u.host = o.host;
    return u.toString();
  } catch {
    return url;
  }
}
