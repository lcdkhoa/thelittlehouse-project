"use client";

import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { useMemo } from "react";
import { createBrandTheme } from "@/styles/theme";

/**
 * Mounts the active brand's CSS-variables theme (light + dark colorSchemes —
 * D-154: brand is host-resolved per request, so one page only ever carries one
 * brand's theme). The active scheme is driven by the `data-color-scheme`
 * attribute on <html> (InitColorSchemeScript in layout.tsx sets it
 * pre-hydration; useColorScheme toggles it) — switching modes swaps CSS
 * variables, not React trees.
 */
export default function ThemeRegistry({
  brandId,
  children,
}: {
  brandId?: string;
  children: React.ReactNode;
}) {
  const theme = useMemo(() => createBrandTheme(brandId), [brandId]);
  return (
    <ThemeProvider theme={theme} defaultMode="system" disableTransitionOnChange>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
