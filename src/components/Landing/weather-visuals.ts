// ─── Weather → visual scene mapping ──────────────────────────────────────────
// Translates time-of-day into a small, declarative "scene" the WeatherScene
// component renders behind the mascot. Tints are intentionally low-alpha so the
// foreground copy stays readable — weather/time shifts the *hue/mood*, not the
// contrast.

import { tokens } from "@/styles/color";

export interface WeatherScene {
  /** Two tint stops blended over the theme background (already alpha-adjusted). */
  tintA: string;
  tintB: string;
  /** Colour of the soft celestial glow (sun/moon), or null to hide it. */
  glow: string | null;
  celestial: "sun" | "moon";
}

// Low-alpha tints keep the bright "Lumen" surface readable.
function rgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Resolve the scene for a time-of-day (day vs night).
 */
export function sceneFor(isDay: boolean): WeatherScene {
  return isDay
    ? {
        tintA: rgba(tokens.sky[300], 0.22),
        tintB: rgba(tokens.gold[300], 0.16),
        glow: rgba(tokens.gold[300], 0.55),
        celestial: "sun",
      }
    : {
        tintA: rgba(tokens.indigo[400], 0.18),
        tintB: rgba(tokens.indigo[800], 0.14),
        glow: rgba(tokens.sky[300], 0.42),
        celestial: "moon",
      };
}
