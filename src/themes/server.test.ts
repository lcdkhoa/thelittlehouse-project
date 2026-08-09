import { describe, expect, it } from "vitest";
import { getThemePreference } from "./server";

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
    expect(await getThemePreference(null)).toEqual({ themePreset: null });
  });

  it("premium teacher → carries their preset", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: "hoc-vui",
    });
    expect(pref).toEqual({ themePreset: "hoc-vui" });
  });

  it("free teacher → carries their preset (D-356: no tier gate)", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "free",
      tierExpiresAt: null,
      themePreset: "hop-mau",
    });
    expect(pref).toEqual({ themePreset: "hop-mau" });
  });

  it("free student → carries their preset (D-356 Decision A1: no role gate)", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "free",
      tierExpiresAt: null,
      themePreset: "muc-tim",
    });
    expect(pref).toEqual({ themePreset: "muc-tim" });
  });

  it("premium student → carries their preset", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: "bang-xanh",
    });
    expect(pref).toEqual({ themePreset: "bang-xanh" });
  });

  it("an expired premium tier changes nothing — the skin is not a paid feature", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "premium",
      tierExpiresAt: new Date("2020-01-01"),
      themePreset: "bang-xanh",
    });
    expect(pref).toEqual({ themePreset: "bang-xanh" });
  });

  it("every role resolves identically for the same preset (Decision A1)", async () => {
    const results = await Promise.all(
      ["student", "teacher", "admin"].map((role) =>
        getThemePreference({ role, tier: "free", tierExpiresAt: null, themePreset: "muc-tim" }),
      ),
    );
    expect(results).toEqual([
      { themePreset: "muc-tim" },
      { themePreset: "muc-tim" },
      { themePreset: "muc-tim" },
    ]);
  });
});
