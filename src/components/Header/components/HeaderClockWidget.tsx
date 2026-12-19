/**
 * HeaderClockWidget — compact live-clock chip for the header.
 * Shown in the global header beside the logo; also used in the course player.
 * Glassmorphism surface; seconds are hidden on mobile (xs).
 */
"use client";

import { useClockTick } from "@/hooks/useClockTick";
import { Box, Typography } from "@mui/material";

export default function HeaderClockWidget() {
  const { timeStr } = useClockTick();

  // Tách timeStr (HH:MM:SS) thành giờ:phút và giây
  const timeParts = timeStr.split(":");
  const hoursAndMinutes = timeParts.length >= 2 ? `${timeParts[0]}:${timeParts[1]}` : timeStr;
  const seconds = timeParts.length === 3 ? `:${timeParts[2]}` : "";

  return (
    <Box
      sx={(theme) => {
        const p = (theme.vars || theme).palette;
        return {
          display: "flex",
          alignItems: "center",
          height: 35,
          gap: 0.8,
          px: 1.2,
          py: 0.5,
          cursor: "default",
          userSelect: "none",
          transition: "all 0.3s ease",
          borderRadius: "var(--lh-radius-md)",
          border: `1px solid ${p.divider}`,
          // Nền mờ Glassmorphism
          backgroundColor: `rgba(${p.background.paperChannel} / 0.6)`,
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          // Shadows resolved from theme tokens (primary-tinted), not hardcoded hex.
          boxShadow: `0 2px 8px rgba(${p.primary.mainChannel} / 0.06)`,
          "&:hover": {
            borderColor: "primary.light",
            boxShadow: `0 4px 12px rgba(${p.primary.mainChannel} / 0.12)`,
          },
        };
      }}
    >
      {/* Đèn báo trạng thái nhấp nháy màu xanh lá cây */}
      <Box
        sx={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          bgcolor: "success.main",
          animation: "pulse-dot 1s infinite ease-in-out",
          "@keyframes pulse-dot": {
            "0%": { opacity: 0.4, transform: "scale(0.8)" },
            "50%": { opacity: 1, transform: "scale(1.2)" },
            "100%": { opacity: 0.4, transform: "scale(0.8)" },
          },
        }}
      />

      {/* Hiển thị thời gian */}
      <Typography
        sx={{
          fontSize: "0.85rem",
          fontWeight: 700,
          fontVariantNumeric: "tabular-nums",
          color: "text.primary",
          lineHeight: 1,
          letterSpacing: "0.02em",
          display: "flex",
          alignItems: "baseline",
        }}
      >
        <span>{hoursAndMinutes}</span>
        {seconds && (
          <Box
            component="span"
            sx={{
              fontSize: "var(--lh-text-xs)",
              fontWeight: 500,
              color: "text.secondary",
              opacity: 0.8,
              ml: 0.1,
              // Tự động ẩn trên mobile (xs), hiển thị từ màn hình sm trở lên
              display: { xs: "none", sm: "inline" },
            }}
          >
            {seconds}
          </Box>
        )}
      </Typography>
    </Box>
  );
}
