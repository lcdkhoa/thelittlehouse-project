import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { ALPHABET, normalizeCertCode } from "./cert-code-format";

describe("normalizeCertCode", () => {
  it("normalizes a code typed with spaces and lower case", () => {
    expect(normalizeCertCode("lh 7k3d 9qx2")).toBe("LH-7K3D-9QX2");
  });

  it("rejects a code containing a glyph outside the alphabet", () => {
    expect(normalizeCertCode("LH-7K3D-9QXU")).toBeNull();
  });

  it("exposes a 32-character alphabet with no ambiguous glyphs", () => {
    expect(ALPHABET).toHaveLength(32);
    for (const glyph of ["I", "L", "O", "U"]) {
      expect(ALPHABET).not.toContain(glyph);
    }
  });
});

describe("module boundaries (D-457 Z2)", () => {
  it("keeps cert-code-format free of Node crypto imports", () => {
    const source = fs.readFileSync(path.join(__dirname, "cert-code-format.ts"), "utf8");
    expect(source).not.toMatch(/from\s+["'](node:)?crypto["']/);
    expect(source).not.toMatch(/require\(\s*["'](node:)?crypto["']\s*\)/);
  });

  it("makes the verify client import the format module", () => {
    const source = fs.readFileSync(
      path.join(__dirname, "../app/verify/CertificateLookup.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/from\s+["']@\/lib\/cert-code["']/);
  });
});
