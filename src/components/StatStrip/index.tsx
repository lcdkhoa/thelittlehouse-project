"use client";

import { Box, Paper, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { tokens } from "@/styles/color";

type StatPalette = "primary" | "secondary" | "success" | "error" | "warning" | "info";

/**
 * StatStrip — the shared summary bar used across course authoring (course
 * editor, lesson editor). A bordered, wrapping row; drop `Stat` items (and any
 * extra block, e.g. a progress bar) inside.
 */
export default function StatStrip({ children }: { children: ReactNode }) {
  return (
    <Paper
      variant="outlined"
      sx={{
        borderRadius: `${tokens.radius.md}px`,
        p: { xs: 2, sm: 2.5 },
        mb: 3,
        display: "flex",
        flexWrap: "wrap",
        gap: { xs: 2.5, sm: 4 },
        alignItems: "center",
      }}
    >
      {children}
    </Paper>
  );
}

/** One stat: a tinted icon square + value + label. */
export function Stat({
  icon,
  value,
  label,
  palette,
}: {
  icon: ReactNode;
  value: ReactNode;
  label: string;
  palette: StatPalette;
}) {
  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 1.25 }}>
      <Box
        sx={(theme) => ({
          width: 38,
          height: 38,
          borderRadius: `${tokens.radius.sm}px`,
          display: "grid",
          placeItems: "center",
          bgcolor: `rgba(${(theme.vars || theme).palette[palette].mainChannel} / 0.12)`,
          color: `${palette}.main`,
          "& svg": { fontSize: 20 },
          ...theme.applyStyles("dark", {
            bgcolor: `rgba(${(theme.vars || theme).palette[palette].mainChannel} / 0.24)`,
          }),
        })}
      >
        {icon}
      </Box>
      <Box>
        <Typography variant="h6" sx={{ lineHeight: 1.1 }}>
          {value}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {label}
        </Typography>
      </Box>
    </Stack>
  );
}
