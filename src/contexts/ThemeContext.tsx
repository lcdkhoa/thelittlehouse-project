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
  const { mode, systemMode, setMode } = useColorScheme();
  const resolved: "light" | "dark" = (mode === "system" ? systemMode : mode) ?? "light";

  // One-time migration from the legacy persistence key ("theme") used before
  // the cssVariables migration, so users keep their saved preference.
  useEffect(() => {
    const legacy = window.localStorage.getItem("theme");
    if (legacy === "light" || legacy === "dark") {
      setMode(legacy);
      window.localStorage.removeItem("theme");
    }
  }, [setMode]);

  const toggleTheme = () => {
    setMode(resolved === "light" ? "dark" : "light");
  };

  return (
    <ThemeContext.Provider value={{ theme: resolved, toggleTheme }}>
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
