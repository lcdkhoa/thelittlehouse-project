"use client";

import { Box, Typography } from "@mui/material";
import type { ReactNode } from "react";

interface LearningImageProps {
  src: string;
  alt?: string;
  quote?: string;
  children?: ReactNode;
  maxWidth?: string | number;
}

/**
 * Premium Learning Image Component
 * Renders an image with smooth hover animations, custom borders matching the site's design language,
 * and a stylized quote/caption block underneath.
 */
export default function LearningImage({
  src,
  alt = "Learning Image",
  quote,
  children,
  maxWidth = "100%",
}: LearningImageProps) {
  const displayQuote = quote || children;

  return (
    <Box
      component="figure"
      sx={{
        my: 4,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        width: "100%",
        mx: "auto",
      }}
    >
      <Box
        sx={{
          position: "relative",
          width: "100%",
          maxWidth: maxWidth,
          borderRadius: 3,
          overflow: "hidden",
          border: (theme) =>
            `1px solid ${theme.palette.mode === "light" ? "rgba(79,70,229,0.15)" : "rgba(165,180,252,0.2)"}`,
          boxShadow: (theme) =>
            theme.palette.mode === "light"
              ? "0 10px 30px rgba(79,70,229,0.06)"
              : "0 10px 30px rgba(0,0,0,0.3)",
          transition:
            "transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
          "&:hover": {
            transform: "translateY(-4px)",
            boxShadow: (theme) =>
              theme.palette.mode === "light"
                ? "0 15px 35px rgba(79,70,229,0.12)"
                : "0 15px 35px rgba(0,0,0,0.45)",
          },
        }}
      >
        <Box
          component="img"
          src={src}
          alt={alt}
          sx={{
            display: "block",
            width: "100%",
            height: "auto",
            objectFit: "contain",
          }}
          loading="lazy"
        />
      </Box>
      {displayQuote && (
        <Box
          component="figcaption"
          sx={{
            mt: 2,
            px: 3,
            textAlign: "center",
            maxWidth: "640px",
          }}
        >
          <Typography
            variant="caption"
            sx={{
              fontStyle: "italic",
              color: "text.secondary",
              fontSize: "0.85rem",
              lineHeight: 1.5,
              display: "inline-block",
              position: "relative",
              px: 1.5,
              "&::before": {
                content: '"“"',
                fontSize: "1.2rem",
                fontFamily: "Georgia, serif",
                color: (theme) => (theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC"),
                position: "absolute",
                left: "-4px",
                top: "-4px",
                opacity: 0.7,
              },
              "&::after": {
                content: '"”"',
                fontSize: "1.2rem",
                fontFamily: "Georgia, serif",
                color: (theme) => (theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC"),
                position: "absolute",
                right: "-4px",
                bottom: "-8px",
                opacity: 0.7,
              },
            }}
          >
            {displayQuote}
          </Typography>
        </Box>
      )}
    </Box>
  );
}
