/**
 * HeaderWeatherWidget — compact weather + clock chip for the header.
 * Shown in the global header beside the logo; also used in the course player.
 */
"use client";

import { useClockTick } from "@/hooks/useClockTick";
import { useWeather } from "@/hooks/useWeather";
import { alpha, useTheme } from "@mui/material/styles";
import { Box, Skeleton, Tooltip, Typography } from "@mui/material";
import WeatherIcon from "@/components/Icons/WeatherIcon";

export default function HeaderWeatherWidget() {
  const muiTheme = useTheme();
  const isDark = muiTheme.palette.mode === "dark";
  const { weather, loading } = useWeather();
  const { timeStr } = useClockTick();

  const borderColor = isDark ? "#30363D" : "#DDE4F5";
  // const bgColor = isDark ? "rgba(22,27,34,0.85)" : "rgba(240,246,255,0.85)";
  const textPrimary = isDark ? "#E6EDF3" : "#1C2B45";
  // const textMuted = isDark ? "#8B949E" : "#6A7B98";

  return (
    <Tooltip
      title={
        weather
          ? `${weather.conditionLabel} · ${weather.city}, ${weather.country}`
          : "Loading weather…"
      }
      placement="bottom"
    >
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
          "&:hover": {
            borderColor: isDark ? "#388ED1" : "#6AB7FF",
            borderRadius: "10px",
            boxShadow: isDark
              ? `0 4px 14px ${alpha("#388ED1", 0.25)}`
              : `0 4px 14px ${alpha("#1E88E5", 0.15)}`,
          },
        }}
      >
        {/* Weather icon */}
        {loading ? (
          <Skeleton variant="circular" width={28} height={28} sx={{ flexShrink: 0 }} />
        ) : weather ? (
          <WeatherIcon condition={weather.condition} isDay={weather.isDay} size={28} />
        ) : (
          <Box sx={{ width: 18, height: 18, opacity: 0.4, fontSize: 12 }}>⛅</Box>
        )}

        {/* Temperature */}
        {loading ? (
          <Skeleton variant="text" width={32} height={18} />
        ) : weather ? (
          <Typography
            sx={{
              fontSize: "1.2rem",
              fontWeight: 600,
              color: textPrimary,
              lineHeight: 1,
              letterSpacing: "0.01em",
            }}
          >
            {weather.temp}°C
          </Typography>
        ) : null}

        {/* Divider */}
        <Box
          sx={{
            width: "1px",
            height: 14,
            backgroundColor: borderColor,
            borderRadius: 1,
            flexShrink: 0,
          }}
        />

        {/* Clock */}
        <Typography
          sx={{
            fontSize: "1.2rem",
            fontWeight: 700,
            fontVariantNumeric: "tabular-nums",
            color: textPrimary,
            lineHeight: 1,
            letterSpacing: "0.04em",
            fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
          }}
        >
          {timeStr}
        </Typography>
      </Box>
    </Tooltip>
  );
}
