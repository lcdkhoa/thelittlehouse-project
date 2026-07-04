"use client";

import { Box } from "@mui/material";
import VideoEmbed from "@/components/content/VideoEmbed";

/**
 * Renders the image/video attached to a quiz prompt, answer, or matching card
 * (quiz_media, D-140). Shared by the course player (QuizRunner) and MatchingField
 * so media renders identically everywhere. Accepts the flat DB shape
 * ({ mediaUrl, mediaKind }) or the nested one ({ url, kind }).
 */
export default function QuizFieldMedia({
  media,
  maxHeight = 260,
}: {
  media:
    | { url?: string | null; kind?: string | null }
    | { mediaUrl?: string | null; mediaKind?: string | null }
    | null
    | undefined;
  maxHeight?: number;
}) {
  const m = media as
    | {
        url?: string | null;
        kind?: string | null;
        mediaUrl?: string | null;
        mediaKind?: string | null;
      }
    | null
    | undefined;
  const url = m?.url ?? m?.mediaUrl;
  const kind = m?.kind ?? m?.mediaKind;
  if (!url || (kind !== "IMAGE" && kind !== "VIDEO")) return null;

  if (kind === "VIDEO") {
    // Zero VideoEmbed's default figure margins so it sits tight in quiz layouts.
    return (
      <Box sx={{ my: 0.75, "& figure": { my: 0 } }}>
        <VideoEmbed url={url} />
      </Box>
    );
  }
  return (
    <Box sx={{ my: 0.75 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        style={{ maxWidth: "100%", maxHeight, borderRadius: 8, display: "block" }}
      />
    </Box>
  );
}
