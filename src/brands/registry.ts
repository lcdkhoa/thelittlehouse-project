// ─── Brand registry + host resolution (D-154) ────────────────────────────────
// Client-safe (pure data + string matching). The ONLY way a brand is selected
// is by matching the request Host against each brand's exact-hostname
// allowlist — never from a cookie, query param or request body. Unknown hosts
// (Vercel previews, IPs, localhost) fall back to the default brand.
//
// D-378: the one white-label customer brand was removed when its contract
// ended, so the registry currently holds a single brand. The machinery is kept
// intact on purpose — onboarding the next customer is `src/brands/<id>.ts` +
// one entry below + the `BrandId` union, with no other code change.

import { nhaNho } from "./nha-nho";
import type { BrandConfig, BrandId } from "./types";

export const DEFAULT_BRAND_ID: BrandId = "nha-nho";

export const BRANDS: Record<BrandId, BrandConfig> = {
  "nha-nho": nhaNho,
};

export function isBrandId(value: unknown): value is BrandId {
  return typeof value === "string" && value in BRANDS;
}

/** Brand by id, falling back to the default brand for unknown/absent ids. */
export function getBrand(id?: string | null): BrandConfig {
  return isBrandId(id) ? BRANDS[id] : BRANDS[DEFAULT_BRAND_ID];
}

/**
 * Pure host→brand matcher over an explicit brand list. Split out from
 * {@link resolveBrandIdFromHost} so the exact-match branch stays exercisable
 * while the registry happens to hold a single (catch-all) brand — the branch is
 * live code the moment another brand is added, and an untested live branch is
 * how a white-label domain silently serves the wrong skin.
 *
 * NOT an injection point for production: the only caller passes the code-owned
 * registry, so nothing request-derived can ever widen the allowlist.
 *
 * @returns the matching brand id, or `null` when no brand claims the host.
 */
export function matchHostToBrand(
  host: string | null | undefined,
  brands: readonly BrandConfig[],
): BrandId | null {
  if (!host) return null;
  const hostname = host.trim().toLowerCase().replace(/:\d+$/, "");
  for (const brand of brands) {
    if (brand.hostnames.includes(hostname)) return brand.id;
  }
  return null;
}

/** Exact-match host → brand id (lowercased, port stripped). Unknown → default. */
export function resolveBrandIdFromHost(host: string | null | undefined): BrandId {
  return matchHostToBrand(host, Object.values(BRANDS)) ?? DEFAULT_BRAND_ID;
}
