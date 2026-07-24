"use client";

import { Box, Typography } from "@mui/material";
import { useEffect, useRef } from "react";
import { PlayIcon } from "@/components/icons";
import { attachHls, isHlsUrl } from "@/utils/attach-hls";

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
  const accent = (theme: { palette: { primary: { main: string } } }) => theme.palette.primary.main;

  // A "direct" URL may be a Bunny HLS playlist (.m3u8), which a bare <video src>
  // can't play in most browsers — attach hls.js for those (D-246). Plain files
  // (mp4/webm/…) just get their src set.
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const v = videoRef.current;
    if (type !== "direct" || !v) return;
    let instance: Awaited<ReturnType<typeof attachHls>> | null = null;
    if (isHlsUrl(embedUrl)) {
      void attachHls(v, embedUrl).then((i) => {
        instance = i;
      });
    } else {
      v.src = embedUrl;
    }
    return () => {
      instance?.destroy();
    };
  }, [type, embedUrl]);

  return (
    <Box
      component="figure"
      sx={{ my: 4, display: "flex", flexDirection: "column", width: "100%", mx: "auto" }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 1.5 }}>
        <PlayIcon size={16} sx={{ color: accent }} />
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
            `1px solid rgba(${(theme.vars || theme).palette.primary.mainChannel} / 0.18)`,
        }}
      >
        {type === "direct" ? (
          <Box
            component="video"
            ref={videoRef}
            controls
            preload="metadata"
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
