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
