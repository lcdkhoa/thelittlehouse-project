import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { BRANDS } from "@/brands/registry";
import { THEMES } from "@/themes/registry";

vi.mock("next/font/google", () => {
  const makeFont = () => (options: { variable: string }) => ({ variable: options.variable });
  return {
    Baloo_2: makeFont(),
    Be_Vietnam_Pro: makeFont(),
    Bricolage_Grotesque: makeFont(),
    Comfortaa: makeFont(),
    IBM_Plex_Mono: makeFont(),
    Literata: makeFont(),
    Nunito: makeFont(),
    Playpen_Sans: makeFont(),
    Roboto_Slab: makeFont(),
    Space_Grotesk: makeFont(),
  };
});

import { ALL_FONT_CLASSES } from "./fonts";

const EXPECTED_FONT_VARIABLES = [
  "--font-baloo2",
  "--font-bevn",
  "--font-nunito",
  "--font-comfortaa",
  "--font-roboto-slab",
  "--font-literata",
  "--font-bricolage",
  "--font-plex-mono",
  "--font-hand",
  "--font-space-grotesk",
] as const;

describe("fonts", () => {
  it("exports the 10 font variables in layout order", () => {
    expect(ALL_FONT_CLASSES.split(" ")).toEqual([...EXPECTED_FONT_VARIABLES]);
  });
});

const RUNTIME_ALIASES = new Set(["--font-display", "--font-body", "--font-mono"]);

function collectUsedFontVars(): Array<{ source: string; slot: string; varName: string }> {
  const used: Array<{ source: string; slot: string; varName: string }> = [];
  const varRegex = /var\((--font-[^)\s,]+)\)/g;

  const sources: Array<{ name: string; fonts: { display: string; body: string; mono: string } }> = [
    ...Object.entries(THEMES).map(([id, meta]) => ({
      name: `theme:${id}`,
      fonts: meta.skin.fonts,
    })),
    ...Object.entries(BRANDS).map(([id, brand]) => ({
      name: `brand:${id}`,
      fonts: brand.fonts,
    })),
  ];

  for (const { name, fonts } of sources) {
    for (const slot of ["display", "body", "mono"] as const) {
      for (const match of fonts[slot].matchAll(varRegex)) {
        const varName = match[1];
        if (!RUNTIME_ALIASES.has(varName)) {
          used.push({ source: name, slot, varName });
        }
      }
    }
  }

  const themePath = path.resolve(process.cwd(), "src/styles/theme.ts");
  const themeSource = fs.readFileSync(themePath, "utf8");
  const themeVars: Array<{ source: string; slot: string; varName: string }> = [];
  for (const match of themeSource.matchAll(varRegex)) {
    const varName = match[1];
    if (!RUNTIME_ALIASES.has(varName)) {
      themeVars.push({ source: "src/styles/theme.ts", slot: "css-var", varName });
    }
  }
  expect(themeVars.length).toBeGreaterThan(0);

  return [...used, ...themeVars];
}

function parseFontsFile(source: string): {
  declaredVarToConst: Map<string, string>;
  attachedConsts: Set<string>;
} {
  const declaredVarToConst = new Map<string, string>();
  const declRegex =
    /const\s+(\w+)\s*=\s*\w+\(\{[^}]*\bvariable:\s*["'](--font-[^"']+)["'][^}]*\}\)/g;

  for (const match of source.matchAll(declRegex)) {
    declaredVarToConst.set(match[2], match[1]);
  }

  const classesMatch = source.match(/export\s+const\s+ALL_FONT_CLASSES\s*=\s*`([^`]*)`/);
  const attachedConsts = new Set<string>();
  if (classesMatch) {
    for (const match of classesMatch[1].matchAll(/\$\{(\w+)\.variable\}/g)) {
      attachedConsts.add(match[1]);
    }
  }

  return { declaredVarToConst, attachedConsts };
}

describe("theme and brand font declarations (src/app/fonts.ts)", () => {
  it("declares and attaches every var(--font-*) used by skins and brands", () => {
    const usedVars = collectUsedFontVars();
    expect(usedVars.length).toBeGreaterThan(0);

    const fontsPath = path.resolve(process.cwd(), "src/app/fonts.ts");
    const fontsSource = fs.readFileSync(fontsPath, "utf8");
    const { declaredVarToConst, attachedConsts } = parseFontsFile(fontsSource);

    expect(declaredVarToConst.size).toBeGreaterThan(0);
    expect(attachedConsts.size).toBeGreaterThan(0);

    for (const { source, slot, varName } of usedVars) {
      const constName = declaredVarToConst.get(varName);
      expect(
        constName,
        `${source} (${slot}) uses ${varName}, which is not declared in src/app/fonts.ts`,
      ).toBeDefined();
      expect(
        attachedConsts.has(constName!),
        `${source} (${slot}) uses ${varName} (const ${constName}), which is not attached via ALL_FONT_CLASSES`,
      ).toBe(true);
    }
  });
});
