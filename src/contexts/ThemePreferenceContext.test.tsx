import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { ThemePreferenceProvider, useThemePreference } from "@/themes/ThemePreferenceContext";

describe("ThemePreferenceContext", () => {
  it("seeds from server initial and updates themePreset via setThemePreset", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemePreferenceProvider initial={{ themePreset: null }}>{children}</ThemePreferenceProvider>
    );

    const { result } = renderHook(() => useThemePreference(), { wrapper });
    expect(result.current.themePreset).toBeNull();

    act(() => {
      result.current.setThemePreset("hoc-vui");
    });
    expect(result.current.themePreset).toBe("hoc-vui");

    act(() => {
      result.current.setThemePreset(null);
    });
    expect(result.current.themePreset).toBeNull();
  });

  /**
   * Replaces the old "keeps canSelect from initial" case: D-357 removed that
   * flag (D-356 had pinned it to `true`, so it no longer gated anything). The
   * invariant still worth holding is that a seeded preset survives as the
   * starting value and every later change is driven purely by setThemePreset.
   */
  it("starts from a seeded preset and switches between skins", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemePreferenceProvider initial={{ themePreset: "nha-nho" }}>
        {children}
      </ThemePreferenceProvider>
    );
    const { result } = renderHook(() => useThemePreference(), { wrapper });
    expect(result.current.themePreset).toBe("nha-nho");

    act(() => result.current.setThemePreset("muc-tim"));
    expect(result.current.themePreset).toBe("muc-tim");

    act(() => result.current.setThemePreset("bang-xanh"));
    expect(result.current.themePreset).toBe("bang-xanh");
  });
});
