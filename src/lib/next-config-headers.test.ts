import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

/**
 * Pins the wiring between next.config.ts and buildSecurityHeaders (D-455 F8 / R4).
 * security-headers.test.ts checks the list itself; this checks that the list is
 * actually served on every path by the real config object.
 */
describe("next.config.ts security headers (D-455 R4)", () => {
  it("serves the security headers on every path", async () => {
    const entries = await nextConfig.headers?.();
    expect(entries).toBeDefined();

    const all = entries?.find((entry) => entry.source === "/:path*");
    expect(all).toBeDefined();

    const keys = (all?.headers ?? []).map((h) => h.key);
    expect(keys).toContain("Strict-Transport-Security");
    expect(keys).toContain("X-Content-Type-Options");
    expect(keys).toContain("Referrer-Policy");
    expect(keys).toContain("Content-Security-Policy");
  });
});
