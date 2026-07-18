import { describe, expect, it } from "vitest";
import { sceneFor } from "./weather-visuals";

/**
 * sceneFor maps time-of-day into a small declarative scene. Both branches emit
 * low-alpha `rgba(...)` tints (readability discipline) and pick the right
 * celestial body. We assert the observable output shape, not the exact hex,
 * except for the always-fixed alpha stops that keep copy readable.
 */
describe("sceneFor", () => {
  it("day scene shows the sun with a warm glow", () => {
    const scene = sceneFor(true);
    expect(scene.celestial).toBe("sun");
    expect(scene.glow).not.toBeNull();
  });

  it("night scene shows the moon with a soft glow", () => {
    const scene = sceneFor(false);
    expect(scene.celestial).toBe("moon");
    expect(scene.glow).not.toBeNull();
  });

  it("emits low-alpha rgba tints (kept readable) for both time-of-day", () => {
    for (const scene of [sceneFor(true), sceneFor(false)]) {
      for (const tint of [scene.tintA, scene.tintB, scene.glow!]) {
        const match = tint.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/);
        expect(match, `${tint} is an rgba() string`).not.toBeNull();
        const [, r, g, b, a] = match!;
        for (const c of [r, g, b]) {
          expect(Number(c)).toBeGreaterThanOrEqual(0);
          expect(Number(c)).toBeLessThanOrEqual(255);
        }
        // Tints/glow are intentionally translucent so foreground copy stays legible.
        expect(Number(a)).toBeGreaterThan(0);
        expect(Number(a)).toBeLessThan(1);
      }
    }
  });

  it("day and night produce distinct scenes", () => {
    const day = sceneFor(true);
    const night = sceneFor(false);
    expect(day.celestial).not.toBe(night.celestial);
    expect(day.tintA).not.toBe(night.tintA);
  });
});
