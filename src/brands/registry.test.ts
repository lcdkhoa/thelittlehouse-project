import { describe, expect, it } from "vitest";
import {
  BRANDS,
  DEFAULT_BRAND_ID,
  getBrand,
  isBrandId,
  matchHostToBrand,
  resolveBrandIdFromHost,
} from "./registry";
import type { BrandConfig } from "./types";

/**
 * Brand registry + host resolution (D-154). A brand is selected ONLY by an
 * exact-hostname allowlist match; every unclaimed host falls back to the default
 * brand.
 *
 * D-378 removed the single white-label customer, so the live registry holds one
 * brand and that brand is the catch-all (`hostnames: []`). The matching branch
 * is still live code — it runs the moment a customer is onboarded — so it is
 * tested through {@link matchHostToBrand} against FIXTURE brands rather than
 * through whichever brands happen to be shipping today. Tests that can only go
 * green because the registry is currently empty of claimants would prove nothing.
 */
const brandFixture = (id: string, hostnames: string[]): BrandConfig =>
  // Only `id` + `hostnames` are read by the matcher; the rest of BrandConfig is
  // irrelevant here and faking it in full would obscure what is under test.
  ({ id, hostnames }) as unknown as BrandConfig;

describe("isBrandId", () => {
  it("accepts a registered brand id", () => {
    expect(isBrandId("nha-nho")).toBe(true);
  });

  it("rejects unknown / non-string values", () => {
    expect(isBrandId("nope")).toBe(false);
    expect(isBrandId("hoc-vui")).toBe(false); // removed in D-378 — must not resolve
    expect(isBrandId(undefined)).toBe(false);
    expect(isBrandId(null)).toBe(false);
    expect(isBrandId(123)).toBe(false);
    expect(isBrandId({})).toBe(false);
  });
});

describe("getBrand", () => {
  it("returns the requested brand by id", () => {
    expect(getBrand("nha-nho").id).toBe("nha-nho");
  });

  it("falls back to the default brand for unknown/absent ids", () => {
    expect(getBrand("unknown").id).toBe(DEFAULT_BRAND_ID);
    expect(getBrand("hoc-vui").id).toBe(DEFAULT_BRAND_ID);
    expect(getBrand(null).id).toBe(DEFAULT_BRAND_ID);
    expect(getBrand(undefined).id).toBe(DEFAULT_BRAND_ID);
  });
});

describe("matchHostToBrand", () => {
  const claimant = brandFixture("client-brand", ["client.example.com", "client.localhost"]);
  const catchAll = brandFixture("nha-nho", []);
  const brands = [catchAll, claimant];

  it("matches an exact claimed hostname → that brand", () => {
    expect(matchHostToBrand("client.example.com", brands)).toBe("client-brand");
    expect(matchHostToBrand("client.localhost", brands)).toBe("client-brand");
  });

  it("lowercases, trims and strips the port before matching", () => {
    expect(matchHostToBrand("Client.Localhost:3000", brands)).toBe("client-brand");
    expect(matchHostToBrand("  client.example.com  ", brands)).toBe("client-brand");
  });

  it("does NOT match a subdomain or suffix of a claimed host", () => {
    // Exact-match only: a wildcard would let `client.example.com.evil.test`
    // claim the brand, which is the whole reason the allowlist is exact.
    expect(matchHostToBrand("sub.client.example.com", brands)).toBeNull();
    expect(matchHostToBrand("client.example.com.evil.test", brands)).toBeNull();
    expect(matchHostToBrand("notclient.example.com", brands)).toBeNull();
  });

  it("returns null when no brand claims the host", () => {
    expect(matchHostToBrand("localhost", brands)).toBeNull();
    expect(matchHostToBrand("some-preview.vercel.app", brands)).toBeNull();
    expect(matchHostToBrand("127.0.0.1:8080", brands)).toBeNull();
  });

  it("returns null for null/undefined/empty host", () => {
    expect(matchHostToBrand(null, brands)).toBeNull();
    expect(matchHostToBrand(undefined, brands)).toBeNull();
    expect(matchHostToBrand("", brands)).toBeNull();
  });

  it("returns null when every brand is a catch-all (the post-D-378 registry)", () => {
    expect(matchHostToBrand("anything.example.com", [catchAll])).toBeNull();
  });
});

describe("resolveBrandIdFromHost", () => {
  it("falls back to default for unknown hosts (previews, IPs, localhost)", () => {
    expect(resolveBrandIdFromHost("localhost")).toBe(DEFAULT_BRAND_ID);
    expect(resolveBrandIdFromHost("some-preview.vercel.app")).toBe(DEFAULT_BRAND_ID);
    expect(resolveBrandIdFromHost("127.0.0.1:8080")).toBe(DEFAULT_BRAND_ID);
  });

  it("falls back to default for null/undefined/empty host", () => {
    expect(resolveBrandIdFromHost(null)).toBe(DEFAULT_BRAND_ID);
    expect(resolveBrandIdFromHost(undefined)).toBe(DEFAULT_BRAND_ID);
    expect(resolveBrandIdFromHost("")).toBe(DEFAULT_BRAND_ID);
  });

  it("resolves every host to the default while no brand claims one (D-378)", () => {
    // Documents the CURRENT registry shape, not a rule: onboarding a customer
    // makes this host resolve to them, and this expectation is meant to fail.
    expect(resolveBrandIdFromHost("hocvui.ngoinhanho.com.vn")).toBe(DEFAULT_BRAND_ID);
  });
});

describe("brand data invariants", () => {
  it("each registry key equals its brand's id", () => {
    for (const [key, brand] of Object.entries(BRANDS)) {
      expect(brand.id).toBe(key);
    }
  });

  it("the default brand claims no hostnames (catch-all)", () => {
    expect(BRANDS[DEFAULT_BRAND_ID].hostnames).toEqual([]);
  });

  it("all declared hostnames are lowercased and unique across brands", () => {
    const all = Object.values(BRANDS).flatMap((b) => b.hostnames);
    for (const h of all) {
      expect(h).toBe(h.toLowerCase());
    }
    expect(new Set(all).size).toBe(all.length);
  });

  it("every brand carries the identity + theming fields the app reads", () => {
    // Guard the guard: an empty registry would satisfy every loop above.
    expect(Object.keys(BRANDS).length).toBeGreaterThan(0);
    for (const brand of Object.values(BRANDS)) {
      expect(brand.siteName).toBeTruthy();
      expect(brand.siteTitle).toBeTruthy();
      expect(brand.fonts.display).toContain("var(--font-");
      expect(brand.semantic.primary.main).toMatch(/^#/);
      expect(typeof brand.flags.billing).toBe("boolean");
    }
  });

  it("the default brand enables billing", () => {
    expect(BRANDS[DEFAULT_BRAND_ID].flags.billing).toBe(true);
  });
});
