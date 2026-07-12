"use client";

// ─── Re-skin a subtree (D-175) ───────────────────────────────────────────────
// Overrides the MUI/--lh CSS variables for its subtree via a wrapper Box, plus a
// nested ThemeProvider so useTheme() consumers (e.g. theme.vars math) agree.
// Identity/header live OUTSIDE this provider and keep the host skin.
import { Box } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { useMemo } from "react";
import { createThemeSkin } from "@/styles/theme";
import { skinCssVars } from "./skin-css-vars";

export default function SkinThemeProvider({
  skinId,
  children,
}: {
  skinId: string;
  children: React.ReactNode;
}) {
  const theme = useMemo(() => createThemeSkin(skinId), [skinId]);
  const vars = useMemo(() => skinCssVars(skinId), [skinId]);
  return (
    <ThemeProvider theme={theme}>
      {/* `display: contents` scopes the CSS variables to descendants without
          introducing a layout box of its own. */}
      <Box data-skin={skinId} sx={{ ...vars, display: "contents" }}>
        {children}
      </Box>
    </ThemeProvider>
  );
}
