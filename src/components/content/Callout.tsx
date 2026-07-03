"use client";

import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Box } from "@mui/material";
import type { ReactNode } from "react";

/**
 * Shared callout block — used by both the Tiptap editor NodeView and the player
 * renderer. Independent of the (soon-retired) /learning module.
 * Colors derive from the semantic feedback palette so callouts re-theme with
 * the brand and stay readable in both modes.
 */
export type CalloutType = "tip" | "info" | "warning" | "note";

const CONFIG: Record<
  CalloutType,
  { icon: ReactNode; paletteKey: "success" | "info" | "warning"; label: string }
> = {
  tip: {
    icon: <LightbulbOutlinedIcon sx={{ fontSize: 18 }} />,
    paletteKey: "success",
    label: "Tip",
  },
  info: {
    icon: <InfoOutlinedIcon sx={{ fontSize: 18 }} />,
    paletteKey: "info",
    label: "Note",
  },
  warning: {
    icon: <WarningAmberIcon sx={{ fontSize: 18 }} />,
    paletteKey: "warning",
    label: "Warning",
  },
  note: {
    icon: <InfoOutlinedIcon sx={{ fontSize: 18 }} />,
    paletteKey: "info",
    label: "Note",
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
  const cfg = CONFIG[type] ?? CONFIG.info;
  return (
    <Box
      sx={(theme) => {
        const channel = (theme.vars || theme).palette[cfg.paletteKey].mainChannel;
        return {
          my: 3,
          borderLeft: `4px solid ${(theme.vars || theme).palette[cfg.paletteKey].main}`,
          borderRadius: "0 8px 8px 0",
          px: 2.5,
          py: 2,
          background: `rgba(${channel} / 0.08)`,
          ...theme.applyStyles("dark", {
            background: `rgba(${channel} / 0.12)`,
          }),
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
          {label ?? cfg.label}
        </Box>
      </Box>
      <Box sx={{ "& p": { m: 0 } }}>{children}</Box>
    </Box>
  );
}
