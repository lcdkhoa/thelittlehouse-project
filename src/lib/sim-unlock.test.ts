import { describe, expect, it } from "vitest";
import {
  parseSimUnlock,
  serializeSimUnlock,
  SIM_UNLOCK_MAX,
  simUnlockCookieName,
} from "./sim-unlock";

describe("sim-unlock (D-349)", () => {
  it("scopes the cookie name per course", () => {
    expect(simUnlockCookieName("c1")).toBe("lh-sim-unlock-c1");
    expect(simUnlockCookieName("c2")).not.toBe(simUnlockCookieName("c1"));
  });

  it("parses an empty / missing value to an empty list", () => {
    expect(parseSimUnlock(undefined)).toEqual([]);
    expect(parseSimUnlock(null)).toEqual([]);
    expect(parseSimUnlock("")).toEqual([]);
    expect(parseSimUnlock("   ")).toEqual([]);
  });

  it("parses and trims a comma-separated list, dropping empty entries", () => {
    expect(parseSimUnlock("m1, m2 ,m3")).toEqual(["m1", "m2", "m3"]);
    expect(parseSimUnlock("m1,,m2,")).toEqual(["m1", "m2"]);
  });

  it("dedupes while serializing, keeping first-seen order", () => {
    expect(serializeSimUnlock(["m1", "m2", "m1"])).toBe("m1,m2");
  });

  it("serializes an empty list to an empty string", () => {
    expect(serializeSimUnlock([])).toBe("");
  });

  it("caps the list, dropping the OLDEST ids so the newest unlock always survives", () => {
    const ids = Array.from({ length: SIM_UNLOCK_MAX + 5 }, (_, i) => `m${i}`);
    const out = parseSimUnlock(serializeSimUnlock(ids));
    expect(out).toHaveLength(SIM_UNLOCK_MAX);
    expect(out.at(-1)).toBe(`m${SIM_UNLOCK_MAX + 4}`);
    expect(out).not.toContain("m0");
  });

  it("fits a whole course unlocked at all three tiers (module + section + lesson) under the 4KB cookie limit", () => {
    // 100 ids ≈ 25-char cuid each; a teacher previewing a course with many locked
    // sections/lessons must not silently lose earlier unlocks.
    const ids = Array.from({ length: 100 }, (_, i) => `c${String(i).padStart(24, "0")}`);
    const value = serializeSimUnlock(ids);
    expect(parseSimUnlock(value)).toHaveLength(100);
    expect(value.length).toBeLessThan(4000);
  });

  it("round-trips a value written by the route", () => {
    const stored = serializeSimUnlock([...parseSimUnlock("m9"), "m1"]);
    expect(stored).toBe("m9,m1");
    expect(parseSimUnlock(stored)).toEqual(["m9", "m1"]);
  });
});
