import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "./csp";
import { buildSecurityHeaders } from "./security-headers";

function headerValue(key: string): string | undefined {
  return buildSecurityHeaders().find((h) => h.key === key)?.value;
}

describe("buildSecurityHeaders (D-455 F8)", () => {
  it("returns exactly the four headers, in spec order", () => {
    expect(buildSecurityHeaders().map((h) => h.key)).toEqual([
      "Content-Security-Policy",
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "Referrer-Policy",
    ]);
  });

  it("keeps the CSP value identical to buildContentSecurityPolicy()", () => {
    expect(headerValue("Content-Security-Policy")).toBe(buildContentSecurityPolicy());
  });

  it("sets HSTS for one year without includeSubDomains or preload", () => {
    const hsts = headerValue("Strict-Transport-Security");
    expect(hsts).toBe("max-age=31536000");
    expect(hsts).not.toContain("includeSubDomains");
    expect(hsts).not.toContain("preload");
  });

  it("sets nosniff and the strict-origin-when-cross-origin referrer policy", () => {
    expect(headerValue("X-Content-Type-Options")).toBe("nosniff");
    expect(headerValue("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("adds no Permissions-Policy in this wave", () => {
    expect(headerValue("Permissions-Policy")).toBeUndefined();
  });
});
