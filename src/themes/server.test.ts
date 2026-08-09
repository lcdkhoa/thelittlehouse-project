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

  it("free teacher → selectable (Pha 3 D-356)", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "free",
      tierExpiresAt: null,
      themePreset: "hop-mau",
    });
    expect(pref).toEqual({ themePreset: "hop-mau", canSelect: true });
  });

  it("free student → selectable (Pha 3 D-356 Decision A1)", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "free",
      tierExpiresAt: null,
      themePreset: "muc-tim",
    });
    expect(pref).toEqual({ themePreset: "muc-tim", canSelect: true });
  });

  it("premium student → selectable (Pha 3 D-356 Decision A1)", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: "bang-xanh",
    });
    expect(pref).toEqual({ themePreset: "bang-xanh", canSelect: true });
  });
});
