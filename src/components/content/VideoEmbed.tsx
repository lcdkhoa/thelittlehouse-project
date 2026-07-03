"use client";

import PlayCircleOutlineIcon from "@mui/icons-material/PlayCircleOutlined";
import { Box, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";

/**
 * Shared video block — YouTube / Vimeo / direct file. Used by the editor
 * NodeView and the player renderer. Independent of the /learning module.
 */
type VideoType = "youtube" | "vimeo" | "direct";

function parseVideoUrl(url: string): { type: VideoType; embedUrl: string } {
  const ytPatterns = [
    /youtube\.com\/watch\?v=([^&?/\s]+)/,
    /youtu\.be\/([^&?/\s]+)/,
    /youtube\.com\/embed\/([^&?/\s]+)/,
    /youtube\.com\/shorts\/([^&?/\s]+)/,
  ];
  for (const pattern of ytPatterns) {
    const match = url.match(pattern);
    if (match) {
      return {
        type: "youtube",
        embedUrl: `https://www.youtube-nocookie.com/embed/${match[1]}?rel=0&modestbranding=1`,
      };
    }
  }
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return { type: "vimeo", embedUrl: `https://player.vimeo.com/video/${vimeo[1]}?dnt=1` };
  return { type: "direct", embedUrl: url };
}

export default function VideoEmbed({
  url,
  title,
  caption,
}: {
  url: string;
  title?: string;
  caption?: string;
}) {
  const { type, embedUrl } = parseVideoUrl(url);
  const accent = (theme: { palette: { primary: { main: string } } }) =>
    theme.palette.primary.main;

  return (
    <Box
      component="figure"
      sx={{ my: 4, display: "flex", flexDirection: "column", width: "100%", mx: "auto" }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 1.5 }}>
        <PlayCircleOutlineIcon sx={{ fontSize: "1rem", color: accent }} />
        <Typography
          variant="caption"
          sx={{
            fontWeight: 600,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            color: accent,
            fontSize: "0.7rem",
          }}
        >
          {type === "youtube" ? "YouTube" : type === "vimeo" ? "Vimeo" : "Video"}
        </Typography>
      </Box>
      <Box
        sx={{
          position: "relative",
          width: "100%",
          paddingBottom: "56.25%",
          borderRadius: 3,
          overflow: "hidden",
          border: (theme) =>
            `1px solid ${alpha(theme.palette.primary.main, theme.palette.mode === "light" ? 0.15 : 0.2)}`,
        }}
      >
        {type === "direct" ? (
          <Box
            component="video"
            controls
            preload="metadata"
            src={embedUrl}
            title={title || "Video"}
            sx={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "contain",
              backgroundColor: "common.black",
            }}
          />
        ) : (
          <Box
            component="iframe"
            src={embedUrl}
            title={title || "Embedded video"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            loading="lazy"
            sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none" }}
          />
        )}
      </Box>
      {caption ? (
        <Box component="figcaption" sx={{ mt: 2, px: 3, textAlign: "center" }}>
          <Typography
            variant="caption"
            sx={{ fontStyle: "italic", color: "text.secondary", fontSize: "0.85rem" }}
          >
            {caption}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}
