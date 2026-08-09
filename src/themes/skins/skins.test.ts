import { describe, expect, it } from "vitest";
import { hopMau } from "./hop-mau";
import { mucTim } from "./muc-tim";
import { bangXanh } from "./bang-xanh";
import type { Ramp, NeutralRamp, ThemeSkin } from "../types";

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

describe("Theme Skins (Pha 3 - D-356)", () => {
  it("hopMau skin satisfies all ramp and contrast ratio requirements", () => {
    verifySkinStructure(hopMau, "hopMau");
  });

  it("mucTim skin satisfies all ramp and contrast ratio requirements", () => {
    verifySkinStructure(mucTim, "mucTim");
  });

  it("bangXanh skin satisfies all ramp and contrast ratio requirements", () => {
    verifySkinStructure(bangXanh, "bangXanh");
  });
});
