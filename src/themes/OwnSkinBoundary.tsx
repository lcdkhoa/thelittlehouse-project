"use client";

// ─── Own-skin boundary (D-175) ───────────────────────────────────────────────
// Applies the CURRENT teacher's own theme skin to its subtree (their /teach
// studio), reading the live preference so the avatar switcher updates instantly.
import { resolveSkinId } from "./registry";
import SkinThemeProvider from "./SkinThemeProvider";
import { useThemePreference } from "./ThemePreferenceContext";

export default function OwnSkinBoundary({
  hostBrandId,
  children,
}: {
  hostBrandId: string;
  children: React.ReactNode;
}) {
  const { themePreset, canSelect } = useThemePreference();
  const skinId = resolveSkinId({ themePreset, canUse: canSelect, hostBrandId });
  return <SkinThemeProvider skinId={skinId}>{children}</SkinThemeProvider>;
}
