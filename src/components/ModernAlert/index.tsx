"use client";

import { Box, IconButton, type SxProps, type Theme } from "@mui/material";
import type { ComponentType, ReactNode } from "react";
import { CheckCircleIcon, XIcon, AlertIcon, InfoIcon, type IconProps } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

export type ModernAlertSeverity = "success" | "error" | "warning" | "info";

const SEVERITY_ICON: Record<ModernAlertSeverity, ComponentType<IconProps>> = {
  success: CheckCircleIcon,
  error: XIcon,
  warning: AlertIcon,
  info: InfoIcon,
};

interface ModernAlertProps {
  /** Drives the accent colour + leading icon. Defaults to "info". */
  severity?: ModernAlertSeverity;
  children: ReactNode;
  /** When provided, renders a close (×) button. */
  onClose?: () => void;
  /**
   * Drop the leading severity icon and keep everything else (wash, border, text
   * colour). For callers that already carry the severity signal next to the box —
   * e.g. a dialog whose own title has the warning icon (`RoleSwitchModal`), where
   * a second one inside the banner just repeats itself.
   */
  hideIcon?: boolean;
  /**
   * Makes the alert addressable — `useFormErrors` scrolls a tier-2 form banner
   * into view by id, and a caller may point `aria-describedby` at it.
   */
  id?: string;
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
  hideIcon = false,
  id,
  sx,
}: ModernAlertProps) {
  const { t } = useTranslation();
  const Icon = SEVERITY_ICON[severity];

  return (
    <Box
      id={id}
      role="alert"
      sx={[
        (theme) => {
          const channel = (theme.vars || theme).palette[severity].mainChannel;
          return {
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 1.5,
            py: 1,
            borderRadius: "var(--lh-radius-sm)",
            border: `1px solid rgba(${channel} / 0.3)`,
            backgroundColor: `rgba(${channel} / 0.1)`,
            color: `${severity}.dark`,
            fontSize: "var(--lh-text-md)",
            lineHeight: 1.5,
          };
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {!hideIcon && <Icon size={18} sx={{ color: `${severity}.main`, flexShrink: 0 }} />}
      <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
      {onClose && (
        <IconButton
          aria-label={t("common.close")}
          size="small"
          onClick={onClose}
          sx={{ m: -0.5, color: "inherit" }}
        >
          <XIcon size={16} />
        </IconButton>
      )}
    </Box>
  );
}
