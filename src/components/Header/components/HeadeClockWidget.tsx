/**
 * HeaderWeatherWidget — compact weather + clock chip for the header.
 * Shown in the global header beside the logo; also used in the course player.
 */
"use client";

import { useClockTick } from "@/hooks/useClockTick";
import { Box, Typography } from "@mui/material";

export default function HeaderWeatherWidget() {
  const { timeStr } = useClockTick();

  // Colors are expressed as sx string tokens (not JS `theme.palette.*` reads):
  // under the CSS-variables theme, string tokens resolve to `--mui-*` vars that
  // flip with the active color scheme, whereas a JS read returns the default
  // (light) scheme's literal and never flips.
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
        border: "1px solid",
        borderColor: "divider",
      }}
    >
      {/* Clock */}
      <Typography
        sx={{
          fontSize: "0.9rem",
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          color: "text.primary",
          lineHeight: 1,
          letterSpacing: "0.04em",
        }}
      >
        {timeStr}
      </Typography>
    </Box>
  );
}
