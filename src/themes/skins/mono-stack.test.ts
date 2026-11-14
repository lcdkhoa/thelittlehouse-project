import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { nhaNho } from "@/brands/nha-nho";
import { THEMES } from "@/themes/registry";

describe("mono font stack (D-449)", () => {
  it("never self-references var(--font-mono) and always uses var(--font-plex-mono)", () => {
    const skins = Object.values(THEMES);
    expect(skins.length).toBeGreaterThan(0);

    for (const meta of skins) {
      expect(meta.skin.fonts.mono).not.toContain("var(--font-mono)");
      expect(meta.skin.fonts.mono).toContain("var(--font-plex-mono)");
    }

    expect(nhaNho.fonts.mono).not.toContain("var(--font-mono)");
    expect(nhaNho.fonts.mono).toContain("var(--font-plex-mono)");
  });

  it("does not declare variable: \"--font-mono\" in src/app/layout.tsx", () => {
    const layoutPath = path.resolve(process.cwd(), "src/app/layout.tsx");
    const layoutSource = fs.readFileSync(layoutPath, "utf8");
    expect(layoutSource).not.toContain('variable: "--font-mono"');
    expect(layoutSource).toContain('variable: "--font-plex-mono"');
  });
});
