/**
 * UtilityControls — the single source of truth for the site's utility cluster
 * (help · language · notifications · account).
 *
 * The global header, the signed-out landing, and the course player all compose
 * THIS component (toggling the items they need) instead of re-implementing the
 * controls. Each item is opt-out via a boolean prop; rendering order is fixed
 * so the cluster looks identical wherever it appears.
 *
 * `help` is the one item that defaults OFF (D-355) — only the global header
 * opts in; the landings and GuestGate keep their existing shape.
 *
 * The old `weather` prop (clock chip) was REMOVED in D-355: once the clock left
 * the global header, all four call sites passed `weather={false}`, so the branch
 * was unreachable. `HeaderClockWidget` itself lives on — `PlayerShell` renders
 * it directly, which is now its only real consumer.
 */
"use client";

import { Box, type SxProps, type Theme } from "@mui/material";
import { CHROME } from "@/styles/chrome";
import HeaderAuth from "./HeaderAuth";
import HeaderLanguageToggle from "./HeaderLanguageToggle";
import HeaderNotificationBell from "./HeaderNotificationBell";
import HeaderHelpMenu from "./HeaderHelpMenu";

interface UtilityControlsProps {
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

/**
 * Hộp chuẩn của một control trong cụm tiện ích phải: 36×36, viền tóc, radius 10.
 *
 * Ba control cạnh nhau từng khai ba lần ba giá trị khác nhau, và nút trợ giúp
 * thì quên khai hẳn — nó rơi về hộp mặc định `size="small"` (~30×30, không viền)
 * nên đứng thấp hơn và nhẹ hơn hai hàng xóm. Gom về một nơi để lệch như thế
 * không lặp lại. Toggle ngôn ngữ rộng theo nội dung nên chỉ mượn chiều cao +
 * viền + radius, không mượn `width`.
 */
export const utilityControlBoxSx = {
  width: CHROME.controlHeight,
  height: CHROME.controlHeight,
  borderRadius: `${CHROME.controlRadius}px`,
  border: "1px solid",
  borderColor: "divider",
  transition: "all 0.2s ease",
} as const;

export default function UtilityControls({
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
      {help ? <HeaderHelpMenu /> : null}
      {language ? <HeaderLanguageToggle /> : null}
      {notifications ? <HeaderNotificationBell /> : null}
      {account ? <HeaderAuth /> : null}
    </Box>
  );
}
