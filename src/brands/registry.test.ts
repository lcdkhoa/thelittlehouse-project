import { describe, expect, it } from "vitest";
import {
  BRANDS,
  DEFAULT_BRAND_ID,
  getBrand,
  isBrandId,
  resolveBrandIdFromHost,
} from "./registry";

/**
 * Brand registry + host resolution (D-154). A brand is selected ONLY by an
 * exact-hostname allowlist match; every unclaimed host falls back to the default
 * brand. These tests exercise the resolver against the real brand data
 * (nha-nho.ts + hoc-vui.ts), so they also guard the data's invariants.
 */
describe("isBrandId", () => {
  it("accepts a registered brand id", () => {
    expect(isBrandId("nha-nho")).toBe(true);
    expect(isBrandId("hoc-vui")).toBe(true);
  });

  it("rejects unknown / non-string values", () => {
    expect(isBrandId("nope")).toBe(false);
    expect(isBrandId(undefined)).toBe(false);
    expect(isBrandId(null)).toBe(false);
    expect(isBrandId(123)).toBe(false);
    expect(isBrandId({})).toBe(false);
  });
});

describe("getBrand", () => {
  it("returns the requested brand by id", () => {
    expect(getBrand("hoc-vui").id).toBe("hoc-vui");
  });

  it("falls back to the default brand for unknown/absent ids", () => {
    expect(getBrand("unknown").id).toBe(DEFAULT_BRAND_ID);
    expect(getBrand(null).id).toBe(DEFAULT_BRAND_ID);
    expect(getBrand(undefined).id).toBe(DEFAULT_BRAND_ID);
  });
});

describe("resolveBrandIdFromHost", () => {
  it("matches an exact claimed hostname → that brand", () => {
    expect(resolveBrandIdFromHost("hocvui.localhost")).toBe("hoc-vui");
  });

  it("lowercases and strips the port before matching", () => {
    expect(resolveBrandIdFromHost("HocVui.Localhost:3000")).toBe("hoc-vui");
    expect(resolveBrandIdFromHost("  hocvui.ngoinhanho.com.vn  ")).toBe("hoc-vui");
  });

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
    for (const brand of Object.values(BRANDS)) {
      expect(brand.siteName).toBeTruthy();
      expect(brand.siteTitle).toBeTruthy();
      expect(brand.fonts.display).toContain("var(--font-");
      expect(brand.semantic.primary.main).toMatch(/^#/);
      expect(typeof brand.flags.billing).toBe("boolean");
    }
  });

  it("the client brand (hoc-vui) hides billing; the default brand enables it", () => {
    expect(BRANDS["hoc-vui"].flags.billing).toBe(false);
    expect(BRANDS[DEFAULT_BRAND_ID].flags.billing).toBe(true);
  });
});
