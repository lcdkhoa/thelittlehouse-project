"use client";

// ─── Client theme-preference state (D-181, hoa văn nền D-360) ────────────────
// Seeded server-side (root layout) so SSR and the first client render agree.
// Holds the live selection so the avatar switcher repaints the teacher's own
// themed subtrees (/teach) instantly on change.
import { createContext, useContext, useMemo, useState } from "react";
import { DEFAULT_PATTERN_INTENSITY, type PatternIntensity } from "@/styles/page-pattern";
import type { ThemePreference } from "./server";

type Ctx = ThemePreference & {
  setThemePreset: (id: string | null) => void;
  setPatternIntensity: (value: PatternIntensity) => void;
};

const ThemePreferenceContext = createContext<Ctx>({
  themePreset: null,
  patternIntensity: DEFAULT_PATTERN_INTENSITY,
  setThemePreset: () => {},
  setPatternIntensity: () => {},
});

export function ThemePreferenceProvider({
  initial,
  children,
}: {
  initial: ThemePreference;
  children: React.ReactNode;
}) {
  const [themePreset, setThemePreset] = useState<string | null>(initial.themePreset);
  const [patternIntensity, setPatternIntensity] = useState<PatternIntensity>(
    initial.patternIntensity,
  );
  const value = useMemo<Ctx>(
    () => ({ themePreset, patternIntensity, setThemePreset, setPatternIntensity }),
    [themePreset, patternIntensity],
  );
  return (
    <ThemePreferenceContext.Provider value={value}>{children}</ThemePreferenceContext.Provider>
  );
}

export function useThemePreference() {
  return useContext(ThemePreferenceContext);
}
