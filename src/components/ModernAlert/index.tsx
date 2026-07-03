"use client";

import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import CloseIcon from "@mui/icons-material/Close";
import ErrorRoundedIcon from "@mui/icons-material/ErrorRounded";
import InfoRoundedIcon from "@mui/icons-material/InfoRounded";
import WarningRoundedIcon from "@mui/icons-material/WarningRounded";
import { Box, IconButton, type SvgIconProps, type SxProps, type Theme } from "@mui/material";
import type { ComponentType, ReactNode } from "react";

export type ModernAlertSeverity = "success" | "error" | "warning" | "info";

const SEVERITY_ICON: Record<ModernAlertSeverity, ComponentType<SvgIconProps>> = {
  success: CheckCircleRoundedIcon,
  error: ErrorRoundedIcon,
  warning: WarningRoundedIcon,
  info: InfoRoundedIcon,
};

interface ModernAlertProps {
  /** Drives the accent colour + leading icon. Defaults to "info". */
  severity?: ModernAlertSeverity;
  children: ReactNode;
  /** When provided, renders a close (×) button. */
  onClose?: () => void;
  sx?: SxProps<Theme>;
}

/**
 * ModernAlert — inline (non-floating) status message. The static counterpart to
 * ModernSnackbar: a severity-tinted, rounded box that sits in the layout (forms,
 * dialogs) where a persistent message belongs. Replaces MUI's Alert.
 */
export default function ModernAlert({
  severity = "info",
  children,
  onClose,
  sx,
}: ModernAlertProps) {
  const Icon = SEVERITY_ICON[severity];

  return (
    <Box
      role="alert"
      sx={[
        (theme) => {
          const channel = (theme.vars || theme).palette[severity].mainChannel;
          return {
            display: "flex",
            alignItems: "flex-start",
            gap: 1,
            px: 1.5,
            py: 1,
            borderRadius: "12px",
            border: `1px solid rgba(${channel} / 0.3)`,
            backgroundColor: `rgba(${channel} / 0.1)`,
            color: `${severity}.dark`,
            fontSize: "0.875rem",
            lineHeight: 1.5,
            ...theme.applyStyles("dark", {
              backgroundColor: `rgba(${channel} / 0.16)`,
              color: `${severity}.light`,
            }),
          };
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      <Icon fontSize="small" sx={{ color: `${severity}.main`, mt: "1px", flexShrink: 0 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
      {onClose && (
        <IconButton
          aria-label="close"
          size="small"
          onClick={onClose}
          sx={{ m: -0.5, color: "inherit" }}
        >
          <CloseIcon sx={{ fontSize: 16 }} />
        </IconButton>
      )}
    </Box>
  );
}
