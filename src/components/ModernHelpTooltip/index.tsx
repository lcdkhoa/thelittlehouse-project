"use client";

import ErrorRoundedIcon from "@mui/icons-material/ErrorRounded";
import HelpOutlineRoundedIcon from "@mui/icons-material/HelpOutlineRounded";
import InfoRoundedIcon from "@mui/icons-material/InfoRounded";
import WarningRoundedIcon from "@mui/icons-material/WarningRounded";
import {
  Box,
  IconButton,
  Tooltip,
  type SvgIconProps,
  type SxProps,
  type Theme,
  type TooltipProps,
} from "@mui/material";
import type { ComponentType, ReactNode } from "react";

export type ModernHelpTooltipVariant = "help" | "info" | "warning" | "error";

const VARIANT_ICON: Record<ModernHelpTooltipVariant, ComponentType<SvgIconProps>> = {
  help: HelpOutlineRoundedIcon,
  info: InfoRoundedIcon,
  warning: WarningRoundedIcon,
  error: ErrorRoundedIcon,
};

// "help" has no MUI palette entry → fall back to the info palette for its accent.
const VARIANT_PALETTE: Record<ModernHelpTooltipVariant, "info" | "warning" | "error"> = {
  help: "info",
  info: "info",
  warning: "warning",
  error: "error",
};

interface ModernHelpTooltipProps {
  /**
   * Tooltip body shown on hover/focus. Pass a string (or rich React nodes), or
   * — with `html` — a trusted HTML string for bold/colour/links.
   */
  title: ReactNode;
  /**
   * Render `title` as HTML (links, <b>, <span style>…). Use ONLY for trusted,
   * static content (e.g. i18n strings) — never user input (XSS). When the body
   * contains a link, the tooltip stays open while hovered so it stays clickable.
   */
  html?: boolean;
  /** Drives the icon + accent colour. Defaults to "help". */
  variant?: ModernHelpTooltipVariant;
  /** Button (and icon) size. Defaults to "small". */
  size?: "small" | "medium";
  /**
   * Bare affordance: drop the tinted round background and shrink the icon, for
   * subtle inline hints next to field labels. Defaults to false (round button).
   */
  bare?: boolean;
  /** Tooltip placement. Defaults to "top". */
  placement?: TooltipProps["placement"];
  /** Accessible label for the button. Defaults to "More information". */
  ariaLabel?: string;
  sx?: SxProps<Theme>;
}

/**
 * ModernHelpTooltip — a small round icon button that reveals an explanatory
 * tooltip on hover/focus. The reusable counterpart to inline helper text: drop
 * it next to a field/label/control to explain, hint, or warn without spending
 * layout space. Variant drives the icon + accent (help/info/warning/error).
 *
 * The tooltip surface is themed for both modes: a near-black panel in light mode
 * and an elevated bordered panel in dark mode, with bright, underlined links.
 */
export default function ModernHelpTooltip({
  title,
  html = false,
  variant = "help",
  size = "small",
  bare = false,
  placement = "top",
  ariaLabel = "More information",
  sx,
}: ModernHelpTooltipProps) {
  const paletteKey = VARIANT_PALETTE[variant];
  const Icon = VARIANT_ICON[variant];
  const dim = size === "small" ? 24 : 32;
  const iconSize = bare ? 14 : size === "small" ? 16 : 20;

  // Surface styling (background, links, bold) is themed globally via the
  // MuiTooltip override in theme.ts — keep this component focused on the icon
  // button + the HTML-body affordance.
  const body =
    html && typeof title === "string" ? (
      <Box component="span" dangerouslySetInnerHTML={{ __html: title }} />
    ) : (
      title
    );

  return (
    <Tooltip
      title={body}
      placement={placement}
      arrow
      enterTouchDelay={0}
      // Keep the tooltip open long enough to move into it and click a link.
      leaveDelay={html ? 120 : 0}
    >
      <IconButton
        aria-label={ariaLabel}
        sx={[
          (theme) => {
            const channel = (theme.vars || theme).palette[paletteKey].mainChannel;
            return {
              width: bare ? "auto" : dim,
              height: bare ? "auto" : dim,
              p: bare ? 0.25 : undefined,
              color: `${paletteKey}.main`,
              // Pure informational affordance — keep the default arrow cursor, not
              // the pointer/hand, so it doesn't read as a clickable action.
              cursor: "default",
              backgroundColor: bare ? "transparent" : `rgba(${channel} / 0.1)`,
              "&:hover": {
                backgroundColor: bare ? "transparent" : `rgba(${channel} / 0.18)`,
              },
              ...theme.applyStyles("dark", {
                backgroundColor: bare ? "transparent" : `rgba(${channel} / 0.16)`,
                "&:hover": {
                  backgroundColor: bare ? "transparent" : `rgba(${channel} / 0.26)`,
                },
              }),
            };
          },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        <Icon sx={{ fontSize: iconSize }} />
      </IconButton>
    </Tooltip>
  );
}
