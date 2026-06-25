/**
 * HeaderWeatherWidget — compact weather + clock chip for the header.
 * Shown in the global header beside the logo; also used in the course player.
 */
"use client";

import { useClockTick } from "@/hooks/useClockTick";
import { useWeather } from "@/hooks/useWeather";
import { useTheme } from "@mui/material/styles";
import { Box, Skeleton, Tooltip, Typography } from "@mui/material";
import WeatherIcon from "@/components/Icons/WeatherIcon";

/**
 * @param clockOnly Compact variant for tight (mobile) bars: keeps the bordered
 *   chip + clock but drops the weather icon, temperature, and divider.
 */
export default function HeaderWeatherWidget({ clockOnly = false }: { clockOnly?: boolean }) {
  const muiTheme = useTheme();
  const isDark = muiTheme.palette.mode === "dark";
  const { weather, loading } = useWeather();
  const { timeStr } = useClockTick();

  const borderColor = isDark ? "#30363D" : "#DDE4F5";
  // const bgColor = isDark ? "rgba(22,27,34,0.85)" : "rgba(240,246,255,0.85)";
  const textPrimary = isDark ? "#E6EDF3" : "#1C2B45";
  // const textMuted = isDark ? "#8B949E" : "#6A7B98";
  const border = isDark ? "#30363D" : "#DDE4F5";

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
          borderRadius: "10px",
          border: `1px solid ${border}`,
        }}
      >
        {/* Weather icon · temperature · divider — dropped in the clock-only
            (mobile) variant to keep the bar compact. */}
        {!clockOnly && (
          <>
            {loading ? (
              <Skeleton variant="circular" width={20} height={20} sx={{ flexShrink: 0 }} />
            ) : weather ? (
              <WeatherIcon condition={weather.condition} isDay={weather.isDay} size={20} />
            ) : (
              <Box sx={{ width: 15, height: 15, opacity: 0.4, fontSize: 12 }}>⛅</Box>
            )}

            {loading ? (
              <Skeleton variant="text" width={32} height={18} />
            ) : weather ? (
              <Typography
                sx={{
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  color: textPrimary,
                  lineHeight: 1,
                  letterSpacing: "0.01em",
                }}
              >
                {weather.temp}°C
              </Typography>
            ) : null}

            <Box
              sx={{
                width: "1px",
                height: 14,
                backgroundColor: borderColor,
                borderRadius: 1,
                flexShrink: 0,
              }}
            />
          </>
        )}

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
    </Tooltip>
  );
}
