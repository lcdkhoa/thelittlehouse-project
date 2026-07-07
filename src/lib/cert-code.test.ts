import { describe, expect, it } from "vitest";
import { generateCertCode } from "./cert-code";

/** Migrated from scripts/check-cert-code.ts (smaller sample for speed). */
const RE = /^LH-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;

describe("generateCertCode", () => {
  it("always matches the LH-XXXX-XXXX Crockford-base32 format", () => {
    for (let i = 0; i < 1000; i++) {
      expect(generateCertCode()).toMatch(RE);
    }
  });

  it("never uses the excluded ambiguous glyphs I/L/O/U in the random blocks", () => {
    // Only inspect the two random blocks — the fixed "LH-" prefix legitimately
    // contains an L/H.
    const blocks = Array.from({ length: 200 }, generateCertCode)
      .flatMap((c) => c.split("-").slice(1))
      .join("");
    expect(blocks).not.toMatch(/[ILOU]/);
  });

  it("is effectively collision-free across a large sample", () => {
    const seen = new Set<string>();
    let dupes = 0;
    for (let i = 0; i < 20_000; i++) {
      const c = generateCertCode();
      if (seen.has(c)) dupes++;
      seen.add(c);
    }
    expect(dupes).toBeLessThanOrEqual(1);
  });
});
