import { describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  ThemePreferenceProvider,
  useThemePreference,
} from "@/themes/ThemePreferenceContext";

describe("ThemePreferenceContext", () => {
  it("seeds from server initial and updates themePreset via setThemePreset", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemePreferenceProvider initial={{ themePreset: null, canSelect: true }}>
        {children}
      </ThemePreferenceProvider>
    );

    const { result } = renderHook(() => useThemePreference(), { wrapper });
    expect(result.current.themePreset).toBeNull();
    expect(result.current.canSelect).toBe(true);

    act(() => {
      result.current.setThemePreset("hoc-vui");
    });
    expect(result.current.themePreset).toBe("hoc-vui");

    act(() => {
      result.current.setThemePreset(null);
    });
    expect(result.current.themePreset).toBeNull();
  });

  it("keeps canSelect from initial even after preset changes", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ThemePreferenceProvider initial={{ themePreset: "nha-nho", canSelect: false }}>
        {children}
      </ThemePreferenceProvider>
    );
    const { result } = renderHook(() => useThemePreference(), { wrapper });
    expect(result.current.canSelect).toBe(false);
    act(() => result.current.setThemePreset("x"));
    expect(result.current.canSelect).toBe(false);
  });
});
