"use client";

import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { useMemo } from "react";
import { createBrandTheme } from "@/styles/theme";

/**
 * Mounts the active brand's CSS-variables theme (light-only — D-154: brand is
 * host-resolved per request, so one page only ever carries one brand's theme).
 * Every palette value resolves to a CSS variable, so scoped runtime overrides
 * (per-course accents) swap variables, not React trees.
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
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
