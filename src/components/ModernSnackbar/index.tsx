"use client";

import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import CloseIcon from "@mui/icons-material/Close";
import ErrorRoundedIcon from "@mui/icons-material/ErrorRounded";
import InfoRoundedIcon from "@mui/icons-material/InfoRounded";
import WarningRoundedIcon from "@mui/icons-material/WarningRounded";
import {
  Box,
  IconButton,
  Snackbar,
  SnackbarContent,
  useTheme,
  Portal,
  type SnackbarOrigin,
  type SvgIconProps,
} from "@mui/material";
import type { ComponentType, ReactNode } from "react";

export type ModernSnackbarSeverity = "success" | "error" | "warning" | "info";

const SEVERITY_ICON: Record<ModernSnackbarSeverity, ComponentType<SvgIconProps>> = {
  success: CheckCircleRoundedIcon,
  error: ErrorRoundedIcon,
  warning: WarningRoundedIcon,
  info: InfoRoundedIcon,
};

interface ModernSnackbarProps {
  open: boolean;
  /** Toast text (or any node). */
  message: ReactNode;
  /** Drives the accent colour + leading icon. Defaults to "info". */
  severity?: ModernSnackbarSeverity;
  onClose: () => void;
  /** ms before auto-hide; pass null to keep it open. Defaults to 4000. */
  autoHideDuration?: number | null;
  anchorOrigin?: SnackbarOrigin;
  /** Show the close (×) button. Defaults to true. */
  showClose?: boolean;
}

/**
 * ModernSnackbar — a self-contained floating toast. Wraps MUI's Snackbar with a
 * severity-coloured, rounded content surface (replaces the Snackbar + Alert
 * combo). Matches the repo's modern treatment: pill radius, soft shadow, a
 * leading severity icon and an optional close button.
 */
export default function ModernSnackbar({
  open,
  message,
  severity = "info",
  onClose,
  autoHideDuration = 3000,
  anchorOrigin = { vertical: "bottom", horizontal: "right" },
  showClose = false,
}: ModernSnackbarProps) {
  const theme = useTheme();
  const palette = theme.palette[severity];
  const Icon = SEVERITY_ICON[severity];

  return (
    <Portal>
      <Snackbar
        open={open}
        autoHideDuration={autoHideDuration}
        onClose={onClose}
        anchorOrigin={anchorOrigin}
      >
        <SnackbarContent
          sx={{
            flexWrap: "nowrap",
            borderRadius: "16px",
            px: 2,
            backgroundColor: palette.main,
            color: palette.contrastText,
            boxShadow: "0 10px 32px rgba(0,0,0,0.28)",
            fontWeight: 500,
            lineHeight: 1.5,
          }}
          message={
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Icon fontSize="small" sx={{ flexShrink: 0 }} />
              <Box component="span" sx={{ minWidth: 0 }}>
                {message}
              </Box>
            </Box>
          }
          action={
            showClose ? (
              <IconButton
                aria-label="close"
                size="small"
                onClick={onClose}
                sx={{ color: "inherit", ml: 1 }}
              >
                <CloseIcon sx={{ fontSize: 18 }} />
              </IconButton>
            ) : undefined
          }
        />
      </Snackbar>
    </Portal>
  );
}
