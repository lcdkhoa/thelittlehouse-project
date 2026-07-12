"use client";

import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { useMemo } from "react";
import { createThemeSkin } from "@/styles/theme";
import { resolveSkinId } from "@/themes/registry";
import { useThemePreference } from "@/themes/ThemePreferenceContext";

/**
 * Mounts the active skin's MUI theme **app-wide** (D-181). The skin = the
 * signed-in user's own theme preference (premium+), resolved fail-closed against
 * the host brand; everyone else gets the host brand skin. Reading the preference
 * from context (seeded server-side, so SSR and the first client render agree)
 * lets the avatar switcher re-skin the WHOLE app — header, catalog, page
 * background (CssBaseline paints `<body>` from `background.default`) — instantly,
 * like a light/dark toggle. Course pages additionally scope to the course
 * OWNER's skin (SkinThemeProvider) so students see the author's look.
 */
export default function ThemeRegistry({
  hostBrandId,
  children,
}: {
  hostBrandId: string;
  children: React.ReactNode;
}) {
  const { themePreset, canSelect } = useThemePreference();
  const skinId = resolveSkinId({ themePreset, canUse: canSelect, hostBrandId });
  const theme = useMemo(() => createThemeSkin(skinId), [skinId]);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
