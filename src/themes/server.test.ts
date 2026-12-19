import { describe, expect, it } from "vitest";
import { getThemePreference, parseThemeOverrides } from "./server";

/**
 * No `@/lib/entitlements` mock any more: D-356 removed the tier lookup and D-357
 * removed the `canSelect` flag it fed. Mocking a module the unit no longer
 * imports would quietly suggest a gate still exists here.
 *
 * The behaviour worth pinning is that the seed is now a pure passthrough of the
 * stored preset — identical for every role and tier, which is the whole point of
 * Decision A1. Each case below therefore varies role/tier and expects the SAME
 * shape back.
 */
describe("getThemePreference", () => {
  it("null user → no preset (anonymous visitors get the host brand skin)", async () => {
    expect(await getThemePreference(null)).toEqual({
      themePreset: null,
      patternIntensity: "soft",
      themeOverrides: null,
    });
  });

  it("premium teacher → carries their preset", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: "hoc-vui",
    });
    expect(pref).toEqual({
      themePreset: "hoc-vui",
      patternIntensity: "soft",
      themeOverrides: null,
    });
  });

  it("free teacher → carries their preset (D-356: no tier gate)", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "free",
      tierExpiresAt: null,
      themePreset: "hop-mau",
    });
    expect(pref).toEqual({
      themePreset: "hop-mau",
      patternIntensity: "soft",
      themeOverrides: null,
    });
  });

  it("free student → carries their preset (D-356 Decision A1: no role gate)", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "free",
      tierExpiresAt: null,
      themePreset: "muc-tim",
    });
    expect(pref).toEqual({
      themePreset: "muc-tim",
      patternIntensity: "soft",
      themeOverrides: null,
    });
  });

  it("premium student → carries their preset", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: "bang-xanh",
    });
    expect(pref).toEqual({
      themePreset: "bang-xanh",
      patternIntensity: "soft",
      themeOverrides: null,
    });
  });

  it("an expired premium tier changes nothing — the skin is not a paid feature", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "premium",
      tierExpiresAt: new Date("2020-01-01"),
      themePreset: "bang-xanh",
    });
    expect(pref).toEqual({
      themePreset: "bang-xanh",
      patternIntensity: "soft",
      themeOverrides: null,
    });
  });

  // ── Hoa văn nền (D-354 pha 4) ─────────────────────────────────────────────
  // Mặc định được giải Ở ĐÂY, không phải ở DB và không phải ở client: cột
  // `pattern_intensity` là NULL cho 39/39 tài khoản đang tồn tại, nên nếu server
  // trả `null` xuống thì mỗi consumer lại phải tự đoán mặc định.
  it("resolves the default intensity for a user who never chose", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "free",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: null,
    });
    expect(pref).toEqual({
      themePreset: null,
      patternIntensity: "soft",
      themeOverrides: null,
    });
  });

  it("carries a real choice through untouched", async () => {
    for (const value of ["flat", "soft", "bold"] as const) {
      const pref = await getThemePreference({
        role: "teacher",
        tier: "free",
        tierExpiresAt: null,
        themePreset: null,
        patternIntensity: value,
      });
      expect(pref.patternIntensity).toBe(value);
    }
  });

  it("falls back to the default for a value the app no longer knows", async () => {
    // Một nấc bị gỡ khỏi code nhưng vẫn còn trong DB của người dùng cũ. Không
    // được để chuỗi lạ đó chui thẳng vào `opacity` của CSS.
    const pref = await getThemePreference({
      role: "teacher",
      tier: "ultra",
      tierExpiresAt: null,
      themePreset: null,
      patternIntensity: "sparkles",
    });
    expect(pref.patternIntensity).toBe("soft");
  });

  it("every role resolves identically for the same preset (Decision A1)", async () => {
    const results = await Promise.all(
      ["student", "teacher", "admin"].map((role) =>
        getThemePreference({ role, tier: "free", tierExpiresAt: null, themePreset: "muc-tim" }),
      ),
    );
    expect(results).toEqual([
      { themePreset: "muc-tim", patternIntensity: "soft", themeOverrides: null },
      { themePreset: "muc-tim", patternIntensity: "soft", themeOverrides: null },
      { themePreset: "muc-tim", patternIntensity: "soft", themeOverrides: null },
    ]);
  });

  it("parses stored themeOverrides without gating (downgraded user keeps stored patch)", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "free",
      themeOverrides: { radiusScale: 0.5, learnLayout: "board" },
    });
    expect(pref.themeOverrides).toEqual({ radiusScale: 0.5, learnLayout: "board" });
  });
});

describe("parseThemeOverrides", () => {
  it("returns null for null/undefined/non-object", () => {
    expect(parseThemeOverrides(null)).toBeNull();
    expect(parseThemeOverrides(undefined)).toBeNull();
    expect(parseThemeOverrides(123)).toBeNull();
    expect(parseThemeOverrides([1])).toBeNull();
  });

  it("parses valid object or JSON string", () => {
    expect(parseThemeOverrides({ radiusScale: 0.5, learnLayout: "board" })).toEqual({
      radiusScale: 0.5,
      learnLayout: "board",
    });
    expect(parseThemeOverrides('{"radiusScale":0.5,"learnLayout":"board"}')).toEqual({
      radiusScale: 0.5,
      learnLayout: "board",
    });
  });

  it("drops unknown keys while keeping valid keys", () => {
    expect(parseThemeOverrides({ density: "airy", foo: 1 })).toEqual({ density: "airy" });
  });

  it("returns null for out-of-range values or malformed JSON", () => {
    expect(parseThemeOverrides({ radiusScale: 5 })).toBeNull();
    expect(parseThemeOverrides("{bad")).toBeNull();
  });
});
