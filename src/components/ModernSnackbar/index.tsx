"use client";

import {
  Box,
  IconButton,
  Snackbar,
  SnackbarContent,
  useTheme,
  Portal,
  type SnackbarOrigin,
} from "@mui/material";
import type { ComponentType, ReactNode } from "react";
import { CheckCircleIcon, XIcon, AlertIcon, HelpIcon, type IconProps } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

export type ModernSnackbarSeverity = "success" | "error" | "warning" | "info";

const SEVERITY_ICON: Record<ModernSnackbarSeverity, ComponentType<IconProps>> = {
  success: CheckCircleIcon,
  error: XIcon,
  warning: AlertIcon,
  info: HelpIcon,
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
 * combo). Playful-Editorial: radius.md, soft shadow, a leading custom severity
 * icon and an optional close button.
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
  const { t } = useTranslation();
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
            borderRadius: "var(--lh-radius-md)",
            px: 2,
            backgroundColor: palette.main,
            color: palette.contrastText,
            boxShadow: "0 10px 32px rgba(0,0,0,0.28)",
            fontWeight: 500,
            lineHeight: 1.5,
          }}
          message={
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Icon size={18} sx={{ flexShrink: 0 }} />
              <Box component="span" sx={{ minWidth: 0 }}>
                {message}
              </Box>
            </Box>
          }
          action={
            showClose ? (
              <IconButton
                aria-label={t("common.close")}
                size="small"
                onClick={onClose}
                sx={{ color: "inherit", ml: 1 }}
              >
                <XIcon size={18} />
              </IconButton>
            ) : undefined
          }
        />
      </Snackbar>
    </Portal>
  );
}
