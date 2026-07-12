"use client";

// ─── Client theme-preference state (D-175) ───────────────────────────────────
// Seeded server-side (root layout) so SSR and the first client render agree.
// Holds the live selection so the avatar switcher repaints the teacher's own
// themed subtrees (/teach) instantly on change.
import { createContext, useContext, useMemo, useState } from "react";
import type { ThemePreference } from "./server";

type Ctx = ThemePreference & { setThemePreset: (id: string | null) => void };

const ThemePreferenceContext = createContext<Ctx>({
  themePreset: null,
  canSelect: false,
  setThemePreset: () => {},
});

export function ThemePreferenceProvider({
  initial,
  children,
}: {
  initial: ThemePreference;
  children: React.ReactNode;
}) {
  const [themePreset, setThemePreset] = useState<string | null>(initial.themePreset);
  const value = useMemo<Ctx>(
    () => ({ themePreset, canSelect: initial.canSelect, setThemePreset }),
    [themePreset, initial.canSelect],
  );
  return (
    <ThemePreferenceContext.Provider value={value}>{children}</ThemePreferenceContext.Provider>
  );
}

export function useThemePreference() {
  return useContext(ThemePreferenceContext);
}
