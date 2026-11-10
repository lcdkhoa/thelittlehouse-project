"use client";

import { Box } from "@mui/material";
import type { ReactNode } from "react";
import { AlertIcon, InfoIcon, LightbulbIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Shared callout block — used by both the Tiptap editor NodeView and the player
 * renderer. Independent of the (soon-retired) /learning module.
 * Colors derive from the semantic feedback palette so callouts re-theme with
 * the brand and stay readable in both modes.
 */
export type CalloutType = "tip" | "info" | "warning" | "note" | "reminder";

const CONFIG: Record<
  CalloutType,
  {
    icon: ReactNode;
    paletteKey: "success" | "info" | "warning" | "error";
    labelKey: string;
  }
> = {
  tip: {
    icon: <LightbulbIcon size={18} />,
    paletteKey: "success",
    labelKey: "content.callout.tip",
  },
  info: {
    icon: <InfoIcon size={18} />,
    paletteKey: "info",
    labelKey: "content.callout.info",
  },
  warning: {
    icon: <AlertIcon size={18} />,
    paletteKey: "warning",
    labelKey: "content.callout.warning",
  },
  note: {
    icon: <InfoIcon size={18} />,
    paletteKey: "info",
    labelKey: "content.callout.note",
  },
  reminder: {
    // Dùng lại icon sẵn có, chỉ đổi sang palette "error"
    icon: <LightbulbIcon size={18} />,
    paletteKey: "error",
    labelKey: "content.callout.reminder",
  },
};

export default function Callout({
  type = "info",
  label,
  children,
}: {
  type?: CalloutType;
  label?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const cfg = CONFIG[type] ?? CONFIG.info;
  // Chỉ callout "reminder" mới dùng nét chữ viết tay ở phần thân
  const isReminder = type === "reminder";
  return (
    <Box
      data-callout={type}
      sx={(theme) => {
        const channel = (theme.vars || theme).palette[cfg.paletteKey].mainChannel;
        return {
          my: 3,
          borderLeft: `4px solid ${(theme.vars || theme).palette[cfg.paletteKey].main}`,
          borderRadius: "0 8px 8px 0",
          px: 2.5,
          py: 2,
          background: `rgba(${channel} / 0.08)`,
        };
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          color: `${cfg.paletteKey}.main`,
          mb: 0.75,
        }}
      >
        {cfg.icon}
        <Box
          component="span"
          sx={{
            fontWeight: 700,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            fontSize: "0.72rem",
          }}
        >
          {label ?? t(cfg.labelKey)}
        </Box>
      </Box>
      <Box
        data-hand={isReminder ? "reminder" : undefined}
        style={isReminder ? { fontFamily: "var(--lh-font-hand)" } : undefined}
        sx={{
          "& p": { m: 0 },
          ...(isReminder ? { fontFamily: "var(--lh-font-hand)" } : {}),
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
