"use client";

import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { appTheme } from "@/styles/theme";

/**
 * Mounts the single CSS-variables theme (light + dark colorSchemes). The
 * active scheme is driven by the `data-color-scheme` attribute on <html>
 * (InitColorSchemeScript in layout.tsx sets it pre-hydration; useColorScheme
 * toggles it) — switching modes swaps CSS variables, not React trees.
 */
export default function ThemeRegistry({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider theme={appTheme} defaultMode="system" disableTransitionOnChange>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
