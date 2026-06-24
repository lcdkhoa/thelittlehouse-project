// ─── Weather → visual scene mapping ──────────────────────────────────────────
// Translates a WeatherCondition (+ day/night + theme mode) into a small,
// declarative "scene" the WeatherScene component renders behind the mascot.
// Tints are intentionally low-alpha so the foreground copy stays readable in
// both light and dark themes — weather shifts the *hue/mood*, not the contrast.

import type { WeatherCondition } from "@/hooks/useWeather";
import { tokens } from "@/styles/color";

export type Precipitation = "rain" | "snow" | "none";
export type Celestial = "sun" | "moon" | "none";

export interface WeatherScene {
  /** Two tint stops blended over the theme background (already alpha-adjusted). */
  tintA: string;
  tintB: string;
  /** Colour of the soft celestial glow (sun/moon), or null to hide it. */
  glow: string | null;
  celestial: Celestial;
  /** Falling particle type + relative density (0–1). */
  precip: Precipitation;
  intensity: number;
  /** Decorative overlays. */
  clouds: boolean;
  fog: boolean;
  lightning: boolean;
}

// Low-alpha tints keep the bright "Lumen" surface readable. Night scenes lean
// a touch stronger because the dark surface can absorb more colour.
function rgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Resolve the scene for a condition. `condition` may be null while weather is
 * still loading — we fall back to a calm "partly cloudy" daytime mood.
 */
export function sceneFor(
  condition: WeatherCondition | null | undefined,
  isDay: boolean,
  dark: boolean,
): WeatherScene {
  const a = (light: number, night: number) => (dark ? night : light);
  const c = condition ?? "partly_cloudy";

  switch (c) {
    case "clear":
      return isDay
        ? {
            tintA: rgba(tokens.sky[300], a(0.22, 0.18)),
            tintB: rgba(tokens.gold[300], a(0.16, 0.12)),
            glow: rgba(tokens.gold[300], a(0.55, 0.4)),
            celestial: "sun",
            precip: "none",
            intensity: 0,
            clouds: false,
            fog: false,
            lightning: false,
          }
        : {
            tintA: rgba(tokens.indigo[400], a(0.18, 0.26)),
            tintB: rgba(tokens.indigo[800], a(0.14, 0.3)),
            glow: rgba(tokens.sky[300], a(0.42, 0.34)),
            celestial: "moon",
            precip: "none",
            intensity: 0,
            clouds: false,
            fog: false,
            lightning: false,
          };

    case "partly_cloudy":
      return {
        tintA: rgba(tokens.sky[300], a(0.18, 0.16)),
        tintB: rgba(tokens.neutral[300], a(0.16, 0.12)),
        glow: isDay ? rgba(tokens.gold[300], a(0.4, 0.28)) : rgba(tokens.sky[300], a(0.32, 0.28)),
        celestial: isDay ? "sun" : "moon",
        precip: "none",
        intensity: 0,
        clouds: true,
        fog: false,
        lightning: false,
      };

    case "cloudy":
      return {
        tintA: rgba(tokens.neutral[400], a(0.2, 0.2)),
        tintB: rgba(tokens.neutral[300], a(0.16, 0.14)),
        glow: null,
        celestial: "none",
        precip: "none",
        intensity: 0,
        clouds: true,
        fog: false,
        lightning: false,
      };

    case "rainy":
      return {
        tintA: rgba(tokens.sky[700], a(0.22, 0.26)),
        tintB: rgba(tokens.neutral[500], a(0.18, 0.2)),
        glow: null,
        celestial: "none",
        precip: "rain",
        intensity: 0.7,
        clouds: true,
        fog: false,
        lightning: false,
      };

    case "thunderstorm":
      return {
        tintA: rgba(tokens.indigo[700], a(0.26, 0.34)),
        tintB: rgba(tokens.neutral[700], a(0.2, 0.28)),
        glow: null,
        celestial: "none",
        precip: "rain",
        intensity: 1,
        clouds: true,
        fog: false,
        lightning: true,
      };

    case "snowy":
      return {
        tintA: rgba(tokens.sky[300], a(0.2, 0.18)),
        tintB: rgba(tokens.neutral[100], a(0.5, 0.16)),
        glow: rgba(tokens.neutral[0], a(0.4, 0.2)),
        celestial: "none",
        precip: "snow",
        intensity: 0.6,
        clouds: true,
        fog: false,
        lightning: false,
      };

    case "foggy":
      return {
        tintA: rgba(tokens.neutral[300], a(0.26, 0.22)),
        tintB: rgba(tokens.neutral[400], a(0.2, 0.2)),
        glow: null,
        celestial: "none",
        precip: "none",
        intensity: 0,
        clouds: false,
        fog: true,
        lightning: false,
      };

    case "windy":
      return {
        tintA: rgba(tokens.mint[300], a(0.18, 0.16)),
        tintB: rgba(tokens.sky[300], a(0.16, 0.14)),
        glow: isDay ? rgba(tokens.gold[300], a(0.34, 0.24)) : null,
        celestial: isDay ? "sun" : "none",
        precip: "none",
        intensity: 0,
        clouds: true,
        fog: false,
        lightning: false,
      };

    default:
      return {
        tintA: rgba(tokens.sky[300], a(0.18, 0.16)),
        tintB: rgba(tokens.neutral[300], a(0.16, 0.12)),
        glow: null,
        celestial: "none",
        precip: "none",
        intensity: 0,
        clouds: false,
        fog: false,
        lightning: false,
      };
  }
}
