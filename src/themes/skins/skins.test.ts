import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getThemeSkin, THEME_IDS } from "../registry";
import { bangXanh } from "./bang-xanh";
import { hocVui } from "./hoc-vui";
import { hopMau } from "./hop-mau";
import { mucTim } from "./muc-tim";
import { tiaSang } from "./tia-sang";
import type { NeutralRamp, Ramp, ThemeSkin } from "../types";

/** WCAG 2.1 relative luminance calculation */
function getLuminance(hex: string): number {
  const cleanHex = hex.replace("#", "");
  const r = parseInt(cleanHex.substring(0, 2), 16) / 255;
  const g = parseInt(cleanHex.substring(2, 4), 16) / 255;
  const b = parseInt(cleanHex.substring(4, 6), 16) / 255;

  const aR = r <= 0.04045 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4);
  const aG = g <= 0.04045 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4);
  const aB = b <= 0.04045 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);

  return 0.2126 * aR + 0.7152 * aG + 0.0722 * aB;
}

export function calculateContrastRatio(color1: string, color2: string): number {
  const l1 = getLuminance(color1);
  const l2 = getLuminance(color2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const REQUIRED_RAMP_SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
const REQUIRED_NEUTRAL_SHADES = [0, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

function verifySkinStructure(skin: ThemeSkin, name: string) {
  const rampKeys = ["primary", "accent", "premium", "success", "error", "info"] as const;

  for (const rampKey of rampKeys) {
    const ramp = skin.ramps[rampKey] as Ramp;
    expect(ramp, `${name} missing ramp ${rampKey}`).toBeDefined();
    for (const shade of REQUIRED_RAMP_SHADES) {
      expect(ramp[shade], `${name} ${rampKey}[${shade}] missing`).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  }

  const neutral = skin.ramps.neutral as NeutralRamp;
  expect(neutral, `${name} missing neutral ramp`).toBeDefined();
  for (const shade of REQUIRED_NEUTRAL_SHADES) {
    expect(neutral[shade], `${name} neutral[${shade}] missing`).toMatch(/^#[0-9A-Fa-f]{6}$/);
  }

  // Check semantic main/contrastText contrast ratio >= 4.5 (WCAG AA)
  const semanticColors = ["primary", "secondary", "success", "warning", "error", "info"] as const;
  for (const colorKey of semanticColors) {
    const sem = skin.semantic[colorKey];
    expect(sem, `${name} missing semantic.${colorKey}`).toBeDefined();
    const ratio = calculateContrastRatio(sem.main, sem.contrastText);
    expect(
      ratio,
      `${name} semantic.${colorKey} contrast ratio ${ratio.toFixed(2)}:1 is below 4.5:1 (main: ${sem.main}, text: ${sem.contrastText})`,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

const SKINS = [
  // `hoc-vui` was a white-label BRAND until D-378; only its visual layer stayed,
  // so it is held to the same ramp/contrast discipline as the born-as-skin ones.
  { id: "hoc-vui", skin: hocVui, name: "hocVui" },
  { id: "hop-mau", skin: hopMau, name: "hopMau" },
  { id: "muc-tim", skin: mucTim, name: "mucTim" },
  { id: "bang-xanh", skin: bangXanh, name: "bangXanh" },
  { id: "tia-sang", skin: tiaSang, name: "tiaSang" },
] as const;

const STRUCTURE_SKINS = [
  { id: "nha-nho", skin: getThemeSkin("nha-nho"), name: "nhaNho" },
  ...SKINS,
] as const;

describe("Theme Skins (Pha 3 - D-356)", () => {
  for (const { skin, name } of STRUCTURE_SKINS) {
    it(`${name} skin satisfies all ramp and contrast ratio requirements`, () => {
      verifySkinStructure(skin, name);
    });
  }
});

/**
 * D-357: the ratios written in each skin's comments used to be hand-estimated and
 * were wrong by up to 2.7 points (`hop-mau` primary was documented 7.9:1 while
 * measuring 5.21:1). The old test only asserted `>= 4.5`, so no amount of drift
 * between the comment and the colour could ever turn it red.
 *
 * This parses the number a comment CLAIMS and compares it to the measured ratio,
 * which makes the documentation itself a tested artefact. A line documents its
 * ratio against white unless it names the other colour ("with dark contrast text
 * #16302C"), in which case that colour is the pair.
 */
const CLAIM_RE =
  /"(#[0-9A-Fa-f]{6})",\s*\/\/.*?([\d.]+):1(?:\s+(?:on white|with dark contrast text\s+(#[0-9A-Fa-f]{6})))/;

describe("documented contrast ratios match the measured value (D-357)", () => {
  for (const { id } of SKINS) {
    it(`${id}: every "N:1" comment is the real measurement`, () => {
      const src = readFileSync(join(__dirname, `${id}.ts`), "utf8").split("\n");
      const checked: string[] = [];

      src.forEach((line, idx) => {
        const m = CLAIM_RE.exec(line);
        if (!m) return;
        const [, hex, claimed, against] = m;
        const actual = calculateContrastRatio(hex, against ?? "#FFFFFF");
        checked.push(`${id}.ts:${idx + 1}`);
        // Comments carry two decimals; the tolerance allows only genuine
        // rounding (±0.05), not the ~2.7-point drift D-357 found.
        expect(
          Number(claimed),
          `${id}.ts:${idx + 1} documents ${claimed}:1 for ${hex} vs ${against ?? "#FFFFFF"} but it measures ${actual.toFixed(2)}:1`,
        ).toBeCloseTo(actual, 1);
      });

      // Guard the guard: if the comment format drifts, this test must not
      // silently pass by matching nothing.
      expect(checked.length, `no ratio comments found in ${id}.ts — regex drifted`).toBe(8);
    });
  }
});

describe("Theme Skin Font Stacks (D-181)", () => {
  it("every skin defines display, body, and mono font stacks referencing CSS variables", () => {
    for (const { skin, name } of SKINS) {
      expect(skin.fonts.display, `${name} display font missing var`).toContain("var(--font-");
      expect(skin.fonts.body, `${name} body font missing var`).toContain("var(--font-");
      expect(skin.fonts.mono, `${name} mono font missing var`).toContain("var(--font-");
    }
  });

  it("nha-nho uses bricolage display font (D-433)", () => {
    expect(getThemeSkin("nha-nho").fonts.display).toContain("var(--font-bricolage)");
  });

  it("hop-mau retains baloo2 display font", () => {
    expect(hopMau.fonts.display).toContain("var(--font-baloo2)");
  });

  it("bang-xanh uses roboto-slab display font", () => {
    expect(bangXanh.fonts.display).toContain("var(--font-roboto-slab)");
  });

  it("muc-tim uses literata display font", () => {
    expect(mucTim.fonts.display).toContain("var(--font-literata)");
  });

  it("tia-sang uses space-grotesk display font", () => {
    expect(tiaSang.fonts.display).toContain("var(--font-space-grotesk)");
  });
});

const TINT_PAIRS = [
  { semanticKey: "primary", rampKey: "primary" },
  { semanticKey: "secondary", rampKey: "accent" },
  { semanticKey: "success", rampKey: "success" },
  { semanticKey: "warning", rampKey: "premium" },
  { semanticKey: "error", rampKey: "error" },
  { semanticKey: "info", rampKey: "info" },
] as const;

describe("text on a tint (D-433)", () => {
  for (const id of THEME_IDS) {
    it(`${id}: semantic dark text on tint 50 and 100 achieves >= 4.5:1 contrast`, () => {
      const skin = getThemeSkin(id);
      for (const { semanticKey, rampKey } of TINT_PAIRS) {
        const darkColor = skin.semantic[semanticKey].dark;
        const ramp = skin.ramps[rampKey] as Ramp;
        const ratio50 = calculateContrastRatio(darkColor, ramp[50]);
        const ratio100 = calculateContrastRatio(darkColor, ramp[100]);
        expect(
          ratio50,
          `${id} ${semanticKey}.dark (${darkColor}) on ${rampKey}[50] (${ramp[50]}) ratio ${ratio50.toFixed(2)}:1 is below 4.5:1`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          ratio100,
          `${id} ${semanticKey}.dark (${darkColor}) on ${rampKey}[100] (${ramp[100]}) ratio ${ratio100.toFixed(2)}:1 is below 4.5:1`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

const EXPECTED_PRESETS: Record<
  (typeof THEME_IDS)[number],
  {
    radiusScale: number;
    buttonShape: string;
    inputStyle: string;
    borderWidth: number;
    shadowStyle: string;
    surface: string;
    density: string;
    typeRatio: number;
  }
> = {
  "nha-nho": {
    radiusScale: 1,
    buttonShape: "radius",
    inputStyle: "outlined",
    borderWidth: 1,
    shadowStyle: "soft",
    surface: "outlined",
    density: "regular",
    typeRatio: 1.25,
  },
  "hoc-vui": {
    radiusScale: 1.5,
    buttonShape: "pill",
    inputStyle: "outlined",
    borderWidth: 0,
    shadowStyle: "cloud",
    surface: "raised",
    density: "airy",
    typeRatio: 1.25,
  },
  "hop-mau": {
    radiusScale: 1.3,
    buttonShape: "pill",
    inputStyle: "outlined",
    borderWidth: 2,
    shadowStyle: "hard",
    surface: "raised",
    density: "airy",
    typeRatio: 1.333,
  },
  "muc-tim": {
    radiusScale: 0.35,
    buttonShape: "radius",
    inputStyle: "underline",
    borderWidth: 1,
    shadowStyle: "none",
    surface: "outlined",
    density: "regular",
    typeRatio: 1.2,
  },
  "bang-xanh": {
    radiusScale: 0.2,
    buttonShape: "radius",
    inputStyle: "outlined",
    borderWidth: 1,
    shadowStyle: "none",
    surface: "filled",
    density: "compact",
    typeRatio: 1.2,
  },
  "tia-sang": {
    radiusScale: 0.55,
    buttonShape: "radius",
    inputStyle: "outlined",
    borderWidth: 1,
    shadowStyle: "crisp",
    surface: "outlined",
    density: "compact",
    typeRatio: 1.25,
  },
};

describe("skin shape presets (Theme 2.0 step 4)", () => {
  it.each(THEME_IDS)("%s ships its preset", (id) => {
    expect(getThemeSkin(id).shape).toMatchObject(EXPECTED_PRESETS[id]);
  });
});
