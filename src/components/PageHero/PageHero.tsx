"use client";

import { Box, Typography, useTheme } from "@mui/material";
import type React from "react";

interface PageHeroProps {
  /** Emoji or icon element shown above title */
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  /** Optional highlighted accent text appended after title */
  accentText?: string;
}

/**
 * PageHero — animated full-width hero used at the top of Blog and Tools pages.
 * Fade-in + slide-up entrance, gradient text title, subtle background glow.
 */
export default function PageHero({ icon, title, subtitle }: PageHeroProps) {
  const theme = useTheme();

  return (
    <Box
      sx={{
        textAlign: "center",
        pt: { xs: 4, md: 6 },
        pb: { xs: 4, md: 5 },
        position: "relative",
        overflow: "hidden",
        // Subtle radial glow behind the text
        "&::before": {
          content: '""',
          position: "absolute",
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          width: "70%",
          height: "200px",
          background:
            theme.palette.mode === "light"
              ? `radial-gradient(ellipse, ${theme.palette.primary.main}18 0%, transparent 70%)`
              : `radial-gradient(ellipse, ${theme.palette.primary.main}22 0%, transparent 70%)`,
          pointerEvents: "none",
          zIndex: 0,
        },
        // Subtle dot-grid pattern
        "&::after": {
          content: '""',
          position: "absolute",
          inset: 0,
          backgroundImage:
            theme.palette.mode === "light"
              ? `radial-gradient(${theme.palette.primary.main}20 1px, transparent 1px)`
              : `radial-gradient(${theme.palette.primary.main}15 1px, transparent 1px)`,
          backgroundSize: "28px 28px",
          pointerEvents: "none",
          zIndex: 0,
          opacity: 0.6,
        },
      }}
    >
      <Box sx={{ position: "relative", zIndex: 1 }}>
        {/* Icon */}
        {icon && (
          <Box
            sx={{
              fontSize: { xs: "2.5rem", md: "3rem" },
              mb: 1.5,
              lineHeight: 1,
              animation: "heroIconPop 0.5s cubic-bezier(0.34, 1.56, 0.64, 1)",
              "@keyframes heroIconPop": {
                from: { transform: "scale(0.5)", opacity: 0 },
                to: { transform: "scale(1)", opacity: 1 },
              },
            }}
          >
            {icon}
          </Box>
        )}

        {/* Title */}
        <Typography
          variant="h2"
          component="h1"
          sx={{
            fontWeight: 700,
            background: `linear-gradient(135deg, ${theme.palette.primary.main} 0%, ${theme.palette.secondary.main} 60%, ${theme.palette.primary.light} 100%)`,
            backgroundClip: "text",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            mb: 1.5,
            letterSpacing: "-0.01em",
            animation: "heroFadeUp 0.6s ease-out",
            "@keyframes heroFadeUp": {
              from: { transform: "translateY(16px)", opacity: 0 },
              to: { transform: "translateY(0)", opacity: 1 },
            },
          }}
        >
          {title}
        </Typography>

        {/* Subtitle */}
        {subtitle && (
          <Typography
            variant="body1"
            color="text.secondary"
            sx={{
              maxWidth: 520,
              mx: "auto",
              lineHeight: 1.7,
              animation: "heroFadeUp 0.7s ease-out",
            }}
          >
            {subtitle}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
