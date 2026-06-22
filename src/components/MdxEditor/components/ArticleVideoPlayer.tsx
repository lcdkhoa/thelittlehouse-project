"use client";

import { Box, Typography } from "@mui/material";
import PlayCircleOutlineIcon from "@mui/icons-material/PlayCircleOutlined";

// ─── Types ───────────────────────────────────────────────────────────────────
interface VideoPlayerProps {
  /** Any video URL: YouTube, Vimeo, or direct MP4/WebM link */
  url: string;
  title?: string;
  caption?: string;
}

type VideoType = "youtube" | "vimeo" | "direct";

interface ParsedVideo {
  type: VideoType;
  embedUrl: string;
}

// ─── URL Parser ───────────────────────────────────────────────────────────────
function parseVideoUrl(url: string): ParsedVideo {
  // YouTube: various formats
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

  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) {
    return {
      type: "vimeo",
      embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?dnt=1`,
    };
  }

  // Direct video file (MP4, WebM, etc.)
  return { type: "direct", embedUrl: url };
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * ArticleVideoPlayer — MDX-embeddable video component for Learning articles.
 *
 * Usage in MDX:
 *   <VideoPlayer url="https://www.youtube.com/watch?v=..." title="..." caption="..." />
 *
 * Supports: YouTube, Vimeo, direct MP4/WebM URLs.
 */
export default function ArticleVideoPlayer({
  url,
  title,
  caption,
}: VideoPlayerProps) {
  const { type, embedUrl } = parseVideoUrl(url);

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
      {/* ── Video Source Label ── */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          mb: 1.5,
          alignSelf: "flex-start",
        }}
      >
        <PlayCircleOutlineIcon
          sx={{
            fontSize: "1rem",
            color: (theme) =>
              theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC",
          }}
        />
        <Typography
          variant="caption"
          sx={{
            fontWeight: 600,
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            color: (theme) =>
              theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC",
            fontSize: "0.7rem",
          }}
        >
          {type === "youtube"
            ? "YouTube"
            : type === "vimeo"
              ? "Vimeo"
              : "Video"}
        </Typography>
      </Box>

      {/* ── Player Container ── */}
      <Box
        sx={{
          position: "relative",
          width: "100%",
          paddingBottom: "56.25%", // 16:9 aspect ratio
          borderRadius: 3,
          overflow: "hidden",
          border: (theme) =>
            `1px solid ${
              theme.palette.mode === "light"
                ? "rgba(79,70,229,0.15)"
                : "rgba(165,180,252,0.2)"
            }`,
          boxShadow: (theme) =>
            theme.palette.mode === "light"
              ? "0 10px 30px rgba(79,70,229,0.06)"
              : "0 10px 30px rgba(0,0,0,0.3)",
          transition:
            "transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
          "&:hover": {
            transform: "translateY(-2px)",
            boxShadow: (theme) =>
              theme.palette.mode === "light"
                ? "0 15px 35px rgba(79,70,229,0.12)"
                : "0 15px 35px rgba(0,0,0,0.45)",
          },
        }}
      >
        {type === "direct" ? (
          // HTML5 video player for direct files
          <Box
            component="video"
            controls
            preload="metadata"
            src={embedUrl}
            title={title || "Video"}
            sx={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              objectFit: "contain",
              backgroundColor: "#000",
            }}
          />
        ) : (
          // iframe embed for YouTube / Vimeo
          <Box
            component="iframe"
            src={embedUrl}
            title={title || "Embedded video"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            loading="lazy"
            sx={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100%",
              height: "100%",
              border: "none",
            }}
          />
        )}
      </Box>

      {/* ── Caption ── */}
      {caption && (
        <Box
          component="figcaption"
          sx={{ mt: 2, px: 3, textAlign: "center", maxWidth: "640px" }}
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
                content: '"\u201c"',
                fontSize: "1.2rem",
                fontFamily: "Georgia, serif",
                color: (theme) =>
                  theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC",
                position: "absolute",
                left: "-4px",
                top: "-4px",
                opacity: 0.7,
              },
              "&::after": {
                content: '"\u201d"',
                fontSize: "1.2rem",
                fontFamily: "Georgia, serif",
                color: (theme) =>
                  theme.palette.mode === "light" ? "#4F46E5" : "#A5B4FC",
                position: "absolute",
                right: "-4px",
                bottom: "-8px",
                opacity: 0.7,
              },
            }}
          >
            {caption}
          </Typography>
        </Box>
      )}
    </Box>
  );
}
