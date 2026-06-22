"use client";

import { Box, Typography } from "@mui/material";

/**
 * Shared image block with caption — used by the editor NodeView and the player
 * renderer. Independent of the /learning module.
 */
export default function ContentImage({
  src,
  alt = "",
  caption,
  maxWidth = "100%",
}: {
  src: string;
  alt?: string;
  caption?: string;
  maxWidth?: string | number;
}) {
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
          maxWidth,
          borderRadius: 3,
          overflow: "hidden",
          border: (theme) =>
            `1px solid ${theme.palette.mode === "light" ? "rgba(79,70,229,0.15)" : "rgba(165,180,252,0.2)"}`,
          boxShadow: (theme) =>
            theme.palette.mode === "light"
              ? "0 10px 30px rgba(79,70,229,0.06)"
              : "0 10px 30px rgba(0,0,0,0.3)",
        }}
      >
        <Box
          component="img"
          src={src}
          alt={alt}
          loading="lazy"
          sx={{ display: "block", width: "100%", height: "auto", objectFit: "contain" }}
        />
      </Box>
      {caption ? (
        <Box component="figcaption" sx={{ mt: 2, px: 3, textAlign: "center", maxWidth: 640 }}>
          <Typography
            variant="caption"
            sx={{
              fontStyle: "italic",
              color: "text.secondary",
              fontSize: "0.85rem",
              lineHeight: 1.5,
            }}
          >
            {caption}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}
