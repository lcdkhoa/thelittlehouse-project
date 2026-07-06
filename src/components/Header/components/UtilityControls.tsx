/**
 * UtilityControls — the single source of truth for the site's utility cluster
 * (weather/clock · language · theme · notifications · account).
 *
 * The global header, the signed-out landing, and the course player all compose
 * THIS component (toggling the items they need) instead of re-implementing the
 * controls. Each item is opt-out via a boolean prop (all default on); rendering
 * order is fixed so the cluster looks identical wherever it appears.
 */
"use client";

import { Box, type SxProps, type Theme } from "@mui/material";
import HeaderAuth from "./HeaderAuth";
import HeaderLanguageToggle from "./HeaderLanguageToggle";
import HeaderNotificationBell from "./HeaderNotificationBell";
import HeaderThemeToggle from "./HeaderThemeToggle";
import HeaderWeatherWidget from "./HeadeClockWidget";

interface UtilityControlsProps {
  /** Show the weather + clock chip. */
  weather?: boolean;
  /** Show the VI/EN language switch. */
  language?: boolean;
  /**
   * Show the light/dark theme toggle.
   * TEMP (remove later): defaults to `false` — dark mode is disabled site-wide
   * and the app renders light only (owner decision, 2026-07-06). To restore dark
   * mode, flip this default back to `true` and revert the light-only forcing in
   * ThemeContext / ThemeRegistry / layout.tsx / PlayerShell.
   */
  theme?: boolean;
  /** Show the notification bell (auto-hides when signed out). */
  notifications?: boolean;
  /** Show the auth control (sign-in button / account menu). */
  account?: boolean;
  /** Wrap the cluster in a translucent blurred pill — keeps the controls legible
   *  when they float over a busy backdrop (e.g. the landing's weather scene). */
  frosted?: boolean;
  /** Extra style overrides for the cluster row. */
  sx?: SxProps<Theme>;
}

export default function UtilityControls({
  weather = true,
  language = true,
  theme = false, // TEMP (remove later): dark mode disabled site-wide — hide the toggle.
  notifications = true,
  account = true,
  frosted = false,
  sx,
}: UtilityControlsProps) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        ...(frosted && {
          px: 0.75,
          py: 0.5,
          borderRadius: 9999,
          border: "1px solid",
          borderColor: "divider",
          backgroundColor: (t) => `rgba(${(t.vars || t).palette.background.paperChannel} / 0.55)`,
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
        }),
        ...sx,
      }}
    >
      {weather ? <HeaderWeatherWidget /> : null}
      {language ? <HeaderLanguageToggle /> : null}
      {theme ? <HeaderThemeToggle /> : null}
      {notifications ? <HeaderNotificationBell /> : null}
      {account ? <HeaderAuth /> : null}
    </Box>
  );
}
