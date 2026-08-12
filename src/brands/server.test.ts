import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrandConfig } from "./types";

/**
 * Server-side brand resolution from the request Host (D-154).
 *
 * D-378 removed the only brand that claimed hostnames, so against the live
 * registry EVERY host now falls back to the catch-all default and the
 * "claimed host" branch of {@link getRequestBrandOrigin} can never fire. That
 * branch is the guard stopping a spoofed Host header from injecting an origin
 * into an auth email — it must stay tested. So the registry seam (the exact
 * seam the next white-label customer plugs into) is faked with two brands here.
 */
const store = vi.hoisted(() => ({
  headers: new Map<string, string>(),
  brands: [] as { id: string; hostnames: string[] }[],
}));

vi.mock("next/headers", () => ({
  headers: async () => ({ get: (k: string) => store.headers.get(k) ?? null }),
}));

vi.mock("./registry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./registry")>();
  return {
    ...actual,
    resolveBrandIdFromHost: (host: string | null | undefined) =>
      actual.matchHostToBrand(host, store.brands as unknown as BrandConfig[]) ??
      actual.DEFAULT_BRAND_ID,
    getBrand: (id?: string | null) =>
      (store.brands.find((b) => b.id === id) as unknown as BrandConfig) ?? actual.getBrand(id),
  };
});

import { DEFAULT_BRAND_ID } from "./registry";
import { getRequestBrand, getRequestBrandOrigin, withOrigin } from "./server";

const CLIENT = { id: "client-brand", hostnames: ["client.example.com", "fwd.example.com"] };
const CATCH_ALL = { id: DEFAULT_BRAND_ID, hostnames: [] };

beforeEach(() => {
  store.headers = new Map();
  store.brands = [CATCH_ALL, CLIENT];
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
    expect((await getRequestBrand()).id).toBe(DEFAULT_BRAND_ID);
  });

  it("resolves a claimed brand host to that brand", async () => {
    store.headers.set("host", "client.example.com");
    expect((await getRequestBrand()).id).toBe(CLIENT.id);
  });

  it("prefers x-forwarded-host over host", async () => {
    // The old version of this test set BOTH headers to unknown hosts and
    // asserted the default brand — it passed whichever header won, so it could
    // never go red. Here only the forwarded host is claimed.
    store.headers.set("host", "unknown.example.com");
    store.headers.set("x-forwarded-host", "fwd.example.com");
    expect((await getRequestBrand()).id).toBe(CLIENT.id);
  });

  it("uses host when x-forwarded-host is absent", async () => {
    store.headers.set("host", "client.example.com");
    expect((await getRequestBrand()).id).toBe(CLIENT.id);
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
    store.headers.set("host", "client.example.com");
    store.headers.set("x-forwarded-proto", "http");
    const { origin } = await getRequestBrandOrigin();
    expect(origin).toBe("http://client.example.com");
  });

  it("defaults the scheme to https when no forwarded proto is present", async () => {
    store.headers.set("host", "client.example.com");
    const { origin } = await getRequestBrandOrigin();
    expect(origin).toBe("https://client.example.com");
  });

  it("builds the origin from x-forwarded-host, not host", async () => {
    store.headers.set("host", "internal.vercel.app");
    store.headers.set("x-forwarded-host", "fwd.example.com");
    const { origin } = await getRequestBrandOrigin();
    expect(origin).toBe("https://fwd.example.com");
  });

  it("never builds an origin from a host no brand claims (spoof guard)", async () => {
    store.brands = [CATCH_ALL]; // the real, post-D-378 registry shape
    store.headers.set("host", "attacker.example.com");
    store.headers.set("x-forwarded-proto", "https");
    const { origin } = await getRequestBrandOrigin();
    expect(origin).toBeNull();
  });
});
