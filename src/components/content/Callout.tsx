"use client";

import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Box } from "@mui/material";
import type { ReactNode } from "react";

/**
 * Shared callout block — used by both the Tiptap editor NodeView and the player
 * renderer. Independent of the (soon-retired) /learning module.
 */
export type CalloutType = "tip" | "info" | "warning" | "note";

const CONFIG: Record<
  CalloutType,
  { icon: ReactNode; bgLight: string; bgDark: string; borderColor: string; label: string }
> = {
  tip: {
    icon: <LightbulbOutlinedIcon sx={{ fontSize: 18 }} />,
    bgLight: "rgba(15,123,108,0.08)",
    bgDark: "rgba(166,227,211,0.1)",
    borderColor: "#0F7B6C",
    label: "Tip",
  },
  info: {
    icon: <InfoOutlinedIcon sx={{ fontSize: 18 }} />,
    bgLight: "rgba(34,124,157,0.08)",
    bgDark: "rgba(102,209,255,0.1)",
    borderColor: "#227C9D",
    label: "Note",
  },
  warning: {
    icon: <WarningAmberIcon sx={{ fontSize: 18 }} />,
    bgLight: "rgba(234,168,0,0.08)",
    bgDark: "rgba(255,214,10,0.1)",
    borderColor: "#EAA800",
    label: "Warning",
  },
  note: {
    icon: <InfoOutlinedIcon sx={{ fontSize: 18 }} />,
    bgLight: "rgba(30,136,229,0.08)",
    bgDark: "rgba(88,166,255,0.1)",
    borderColor: "#1E88E5",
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
      sx={{
        my: 3,
        borderLeft: `4px solid ${cfg.borderColor}`,
        borderRadius: "0 8px 8px 0",
        px: 2.5,
        py: 2,
        background: (theme) => (theme.palette.mode === "light" ? cfg.bgLight : cfg.bgDark),
      }}
    >
      <Box
        sx={{ display: "flex", alignItems: "center", gap: 0.75, color: cfg.borderColor, mb: 0.75 }}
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
