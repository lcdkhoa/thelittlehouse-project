"use client";

import { useColorScheme } from "@mui/material/styles";
import type React from "react";
import { createContext, useContext, useEffect } from "react";

interface ThemeContextType {
  /** The RESOLVED scheme ("system" is resolved to what the OS says). */
  theme: "light" | "dark";
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

/**
 * Thin adapter over MUI's useColorScheme so existing consumers keep the
 * `{ theme, toggleTheme }` API. Must render INSIDE ThemeRegistry (the MUI
 * ThemeProvider) — see Providers.tsx. Persistence + the pre-hydration
 * attribute are handled by MUI (localStorage "mui-mode" + InitColorSchemeScript).
 */
export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { setMode } = useColorScheme();

  // TEMP (remove later): dark mode is disabled site-wide (owner decision,
  // 2026-07-06) — the app renders LIGHT only and the header theme toggle is
  // hidden (UtilityControls). We hard-code the resolved scheme to "light",
  // make toggling a no-op, and force MUI to light on mount so any previously
  // persisted "dark"/"system" preference (localStorage "mui-mode" or the legacy
  // "theme" key) is overridden. To restore dark mode: revert this block to the
  // resolved-from-useColorScheme logic + real toggle, re-enable `theme` in
  // UtilityControls, and revert the light-only forcing in ThemeRegistry /
  // layout.tsx / PlayerShell.
  useEffect(() => {
    setMode("light");
    window.localStorage.removeItem("theme");
  }, [setMode]);

  const toggleTheme = () => {
    /* no-op while dark mode is disabled */
  };

  return (
    <ThemeContext.Provider value={{ theme: "light", toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
