import { beforeEach, describe, expect, it, vi } from "vitest";

/** Server-side brand resolution from the request Host (D-154). */

const store = vi.hoisted(() => ({ headers: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  headers: async () => ({ get: (k: string) => store.headers.get(k) ?? null }),
}));

import { getRequestBrand, getRequestBrandOrigin, withOrigin } from "./server";
import { DEFAULT_BRAND_ID } from "./registry";

beforeEach(() => {
  store.headers = new Map();
});

describe("withOrigin", () => {
  it("swaps the origin of an absolute URL, preserving path/query/hash", () => {
    expect(withOrigin("https://a.com/x?y=1#z", "http://b.test")).toBe("http://b.test/x?y=1#z");
  });

  it("returns the URL unchanged when origin is null", () => {
    expect(withOrigin("https://a.com/x", null)).toBe("https://a.com/x");
  });

  it("returns the URL unchanged when it isn't a valid absolute URL", () => {
    expect(withOrigin("/relative/path", "http://b.test")).toBe("/relative/path");
  });
});

describe("getRequestBrand", () => {
  it("falls back to the default brand for an unknown host", async () => {
    store.headers.set("host", "unknown.example.com");
    const brand = await getRequestBrand();
    expect(brand.id).toBe(DEFAULT_BRAND_ID);
  });

  it("prefers x-forwarded-host over host", async () => {
    store.headers.set("host", "unknown.example.com");
    store.headers.set("x-forwarded-host", "another.example.com");
    const brand = await getRequestBrand();
    expect(brand.id).toBe(DEFAULT_BRAND_ID);
  });

  it("resolves a claimed brand host to that brand", async () => {
    store.headers.set("host", "hocvui.localhost");
    const brand = await getRequestBrand();
    expect(brand.id).toBe("hoc-vui");
  });
});

describe("getRequestBrandOrigin", () => {
  it("returns a null origin when there is no host", async () => {
    const { origin } = await getRequestBrandOrigin();
    expect(origin).toBeNull();
  });

  it("returns a null origin for the default brand (empty allowlist)", async () => {
    store.headers.set("host", "unknown.example.com"); // → default brand, no hostnames
    const { origin, brand } = await getRequestBrandOrigin();
    expect(brand.id).toBe(DEFAULT_BRAND_ID);
    expect(origin).toBeNull();
  });

  it("builds the origin from the forwarded proto + host for a claimed brand", async () => {
    store.headers.set("host", "hocvui.localhost");
    store.headers.set("x-forwarded-proto", "http");
    const { origin } = await getRequestBrandOrigin();
    expect(origin).toBe("http://hocvui.localhost");
  });
});
