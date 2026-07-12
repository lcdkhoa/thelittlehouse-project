import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/entitlements", () => ({
  hasFeatureForTier: vi.fn(async (tier: string) => tier === "premium" || tier === "ultra"),
}));

import { getThemePreference } from "./server";

describe("getThemePreference", () => {
  it("null user → not selectable", async () => {
    expect(await getThemePreference(null)).toEqual({ themePreset: null, canSelect: false });
  });

  it("premium teacher → selectable", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: "hoc-vui",
    });
    expect(pref).toEqual({ themePreset: "hoc-vui", canSelect: true });
  });

  it("free teacher → carries preset but not selectable", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "free",
      tierExpiresAt: null,
      themePreset: "hoc-vui",
    });
    expect(pref).toEqual({ themePreset: "hoc-vui", canSelect: false });
  });

  it("student → never selectable", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    expect(pref.canSelect).toBe(false);
  });
});
