"use client";

import { Box } from "@mui/material";
import VideoEmbed from "@/components/content/VideoEmbed";
import LimitedAudioPlayer from "./LimitedAudioPlayer";

/** A question's server-granted audio play budget (D-250). */
export interface AudioBudget {
  lessonId: string;
  questionId: string;
  maxPlays: number;
  playsUsed: number;
  attemptId?: string | null;
  shareToken?: string | null;
  /** QuizFieldMedia has no locale context of its own, so `t` comes from the caller. */
  t: (key: string, params?: Record<string, string | number>) => string;
}

/**
 * Renders the image/video/audio attached to a quiz prompt, answer, or matching
 * card (quiz_media, D-140; AUDIO added D-192). Shared by the course player
 * (QuizRunner) and MatchingField so media renders identically everywhere. Accepts
 * the flat DB shape ({ mediaUrl, mediaKind }) or the nested one ({ url, kind }).
 *
 * With an `audioBudget` whose `maxPlays > 0` the audio switches to
 * `LimitedAudioPlayer` — no native controls, no seek bar, server-counted plays
 * (D-250). Without one it stays the plain `<audio controls>` it has always been,
 * so every existing audio question is untouched.
 */
export default function QuizFieldMedia({
  media,
  maxHeight = 260,
  audioBudget,
}: {
  media:
    | { url?: string | null; kind?: string | null }
    | { mediaUrl?: string | null; mediaKind?: string | null }
    | null
    | undefined;
  maxHeight?: number;
  audioBudget?: AudioBudget;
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
  if (!url || (kind !== "IMAGE" && kind !== "VIDEO" && kind !== "AUDIO")) return null;

  if (kind === "AUDIO") {
    if (audioBudget && audioBudget.maxPlays > 0) {
      return (
        <LimitedAudioPlayer
          url={url}
          lessonId={audioBudget.lessonId}
          questionId={audioBudget.questionId}
          maxPlays={audioBudget.maxPlays}
          playsUsed={audioBudget.playsUsed}
          attemptId={audioBudget.attemptId ?? null}
          shareToken={audioBudget.shareToken ?? null}
          t={audioBudget.t}
        />
      );
    }
    return (
      <Box sx={{ my: 0.75 }}>
        <audio controls preload="metadata" src={url} style={{ width: "100%" }} />
      </Box>
    );
  }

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
