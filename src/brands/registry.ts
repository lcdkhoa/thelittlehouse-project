// ─── Brand registry + host resolution (D-154) ────────────────────────────────
// Client-safe (pure data + string matching). The ONLY way a brand is selected
// is by matching the request Host against each brand's exact-hostname
// allowlist — never from a cookie, query param or request body. Unknown hosts
// (Vercel previews, IPs, localhost) fall back to the default brand.

import { hocVui } from "./hoc-vui";
import { nhaNho } from "./nha-nho";
import type { BrandConfig, BrandId } from "./types";

export const DEFAULT_BRAND_ID: BrandId = "nha-nho";

export const BRANDS: Record<BrandId, BrandConfig> = {
  "nha-nho": nhaNho,
  "hoc-vui": hocVui,
};

export function isBrandId(value: unknown): value is BrandId {
  return typeof value === "string" && value in BRANDS;
}

/** Brand by id, falling back to the default brand for unknown/absent ids. */
export function getBrand(id?: string | null): BrandConfig {
  return isBrandId(id) ? BRANDS[id] : BRANDS[DEFAULT_BRAND_ID];
}

/** Exact-match host → brand id (lowercased, port stripped). Unknown → default. */
export function resolveBrandIdFromHost(host: string | null | undefined): BrandId {
  if (!host) return DEFAULT_BRAND_ID;
  const hostname = host.trim().toLowerCase().replace(/:\d+$/, "");
  for (const brand of Object.values(BRANDS)) {
    if (brand.hostnames.includes(hostname)) return brand.id;
  }
  return DEFAULT_BRAND_ID;
}
