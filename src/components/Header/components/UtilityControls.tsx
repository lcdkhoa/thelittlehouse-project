/**
 * UtilityControls — the single source of truth for the site's utility cluster
 * (weather/clock · help · language · notifications · account).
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
import HeaderClockWidget from "./HeaderClockWidget";
import HeaderHelpMenu from "./HeaderHelpMenu";

interface UtilityControlsProps {
  /** Show the weather + clock chip. */
  weather?: boolean;
  /** Show the VI/EN language switch. */
  language?: boolean;
  /** Show the notification bell (auto-hides when signed out). */
  notifications?: boolean;
  /** Show the auth control (sign-in button / account menu). */
  account?: boolean;
  /** Show the "?" help popover (D-355). Default OFF: the landings and GuestGate
   *  keep their current shape; only the global header opts in. */
  help?: boolean;
  /** Wrap the cluster in a translucent blurred pill — keeps the controls legible
   *  when they float over a busy backdrop (e.g. the landing's weather scene). */
  frosted?: boolean;
  /** Extra style overrides for the cluster row. */
  sx?: SxProps<Theme>;
}

export default function UtilityControls({
  weather = true,
  language = true,
  notifications = true,
  account = true,
  help = false,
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
      {weather ? <HeaderClockWidget /> : null}
      {help ? <HeaderHelpMenu /> : null}
      {language ? <HeaderLanguageToggle /> : null}
      {notifications ? <HeaderNotificationBell /> : null}
      {account ? <HeaderAuth /> : null}
    </Box>
  );
}
