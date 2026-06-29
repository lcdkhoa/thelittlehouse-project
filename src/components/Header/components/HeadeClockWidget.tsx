/**
 * HeaderWeatherWidget — compact weather + clock chip for the header.
 * Shown in the global header beside the logo; also used in the course player.
 */
"use client";

import { useClockTick } from "@/hooks/useClockTick";
import { useTheme } from "@mui/material/styles";
import { Box, Typography } from "@mui/material";

export default function HeaderWeatherWidget() {
  const muiTheme = useTheme();
  const isDark = muiTheme.palette.mode === "dark";
  const { timeStr } = useClockTick();

  const textPrimary = isDark ? "#E6EDF3" : "#1C2B45";
  const border = isDark ? "#30363D" : "#DDE4F5";

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: 1.5,
        py: 0.6,
        cursor: "default",
        userSelect: "none",
        transition: "all 0.3s ease",
        borderRadius: "10px",
        border: `1px solid ${border}`,
      }}
    >
      {/* Clock */}
      <Typography
        sx={{
          fontSize: "0.9rem",
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          color: textPrimary,
          lineHeight: 1,
          letterSpacing: "0.04em",
        }}
      >
        {timeStr}
      </Typography>
    </Box>
  );
}
