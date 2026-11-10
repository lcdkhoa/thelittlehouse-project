"use client";

import {
  Box,
  CircularProgress,
  IconButton,
  Stack,
  Typography,
  alpha,
  useTheme,
} from "@mui/material";
import { useCallback, useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "@/components/icons";
import { useSimulationSessionContext } from "@/contexts/SimulationSessionContext";
import { hasPlaysLeft, remainingPlays } from "@/lib/quiz-audio-plays";

/**
 * Quiz audio with a limited number of plays (D-250).
 *
 * NO seek bar: the `<audio>` element is rendered without `controls`, the progress
 * strip is a plain div nobody can drag, and any seek that slips through anyway
 * (media keys, an extension, a script) is snapped back to the furthest position the
 * learner actually played. Anti-seek is client-side only — HTTP Range makes
 * server-side prevention impossible — and that is the most this can honestly claim.
 *
 * One "play" = one start FROM THE BEGINNING. Pausing and resuming inside the same
 * play is free. Every play is granted by the SERVER
 * (`POST /api/lessons/[id]/quiz/audio-play`); this component never decrements a
 * budget on its own, and always adopts the server's count — so a second tab, a
 * reload, or cleared localStorage cannot manufacture extra plays.
 */
export default function LimitedAudioPlayer({
  url,
  lessonId,
  questionId,
  maxPlays,
  playsUsed: initialPlaysUsed,
  attemptId = null,
  shareToken = null,
  disabled = false,
  t,
}: {
  url: string;
  lessonId: string;
  questionId: string;
  maxPlays: number;
  playsUsed: number;
  attemptId?: string | null;
  shareToken?: string | null;
  disabled?: boolean;
  t: (key: string, params?: Record<string, string | number>) => string;
}) {
  const theme = useTheme();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /** Furthest position genuinely played — the mark a stray seek is pulled back to. */
  const watched = useRef(0);

  // Mô phỏng học sinh chặt (D-349) & khách qua link chia sẻ (D-443 #18):
  // lượt được đếm trong phiên ephemeral / localStorage, không gọi route audio-play.
  const session = useSimulationSessionContext();
  const ephemeral =
    session?.mode === "simulate" || session?.mode === "guest" || Boolean(shareToken);

  const initialPlays =
    ephemeral && session?.audioPlaysUsed?.[questionId] != null
      ? session.audioPlaysUsed[questionId]
      : initialPlaysUsed;

  const [playsUsed, setPlaysUsed] = useState(initialPlays);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  const left = remainingPlays(maxPlays, playsUsed);
  const canStart = hasPlaysLeft(maxPlays, playsUsed);

  /** Ask the server for one play. Returns true when playback may begin. */
  const claimPlay = useCallback(async (): Promise<boolean> => {
    if (ephemeral) {
      // Không fetch một lần nào: chế độ mô phỏng và khách không để lại dấu vết ghi DB.
      session?.notePlay(questionId);
      setPlaysUsed((n) => n + 1);
      return true;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = shareToken ? `?share=${encodeURIComponent(shareToken)}` : "";
      const res = await fetch(`/api/lessons/${lessonId}/quiz/audio-play${qs}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId, attemptId }),
      });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        setError(t("courses.quiz.audioPlaysExhausted"));
        // Adopt the server's verdict: another tab may have spent the last play.
        setPlaysUsed(maxPlays);
        return false;
      }
      setPlaysUsed(json.data.playsUsed ?? playsUsed + 1);
      return true;
    } catch {
      setError(t("courses.quiz.audioPlayFailed"));
      return false;
    } finally {
      setLoading(false);
    }
  }, [attemptId, lessonId, maxPlays, playsUsed, questionId, session, shareToken, ephemeral, t]);

  const onToggle = async () => {
    const el = audioRef.current;
    if (!el || disabled) return;

    if (playing) {
      el.pause();
      return;
    }
    // Resuming mid-clip is free — no new play is claimed.
    if (started && el.currentTime > 0 && !el.ended) {
      void el.play();
      return;
    }
    // Starting from the beginning spends one play.
    if (!canStart) return;
    if (!(await claimPlay())) return;
    watched.current = 0;
    el.currentTime = 0;
    setStarted(true);
    void el.play();
  };

  /** Anti-seek: pull any jump back to the furthest genuinely-played position. */
  const onSeeking = () => {
    const el = audioRef.current;
    if (!el) return;
    if (Math.abs(el.currentTime - watched.current) > 1) el.currentTime = watched.current;
  };

  const onTimeUpdate = () => {
    const el = audioRef.current;
    if (!el) return;
    // Only advance on real playback (a small step), never on a jump.
    if (el.currentTime > watched.current && el.currentTime - watched.current < 1.5) {
      watched.current = el.currentTime;
    }
    setProgress(el.duration ? (watched.current / el.duration) * 100 : 0);
  };

  useEffect(() => {
    const el = audioRef.current;
    /* v8 ignore next -- the <audio> renders unconditionally, so the ref is always set. */
    if (!el) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => {
      setPlaying(false);
      // Finished: the next press starts a NEW play and spends a play.
      setStarted(false);
      watched.current = 0;
    };
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    return () => {
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
    };
  }, []);

  return (
    <Box sx={{ my: 1 }}>
      {/* controls deliberately OFF — this is why there is no scrubber to drag. */}
      <audio
        ref={audioRef}
        src={url}
        preload="none"
        onSeeking={onSeeking}
        onTimeUpdate={onTimeUpdate}
      />
      <Stack
        direction="row"
        spacing={1.5}
        sx={{
          alignItems: "center",
          p: 1.25,
          borderRadius: 2,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: alpha(theme.palette.primary.main, 0.04),
        }}
      >
        <IconButton
          onClick={onToggle}
          disabled={disabled || loading || (!playing && !started && !canStart)}
          color="primary"
          aria-label={t(playing ? "courses.quiz.audioPause" : "courses.quiz.audioPlay")}
        >
          {loading ? (
            <CircularProgress size={20} />
          ) : playing ? (
            <PauseIcon size={20} />
          ) : (
            <PlayIcon size={20} />
          )}
        </IconButton>

        {/* Progress is display-only: no onClick, no slider, nothing to drag. */}
        <Box sx={{ flex: 1, height: 6, borderRadius: 3, bgcolor: "divider", overflow: "hidden" }}>
          <Box
            sx={{
              width: `${Math.min(100, progress)}%`,
              height: "100%",
              bgcolor: "primary.main",
              transition: "width .2s linear",
            }}
          />
        </Box>

        <Typography variant="caption" sx={{ color: "text.secondary", whiteSpace: "nowrap" }}>
          {left === null
            ? t("courses.quiz.audioUnlimited")
            : left > 0
              ? t("courses.quiz.audioPlaysLeft", { left, max: maxPlays })
              : t("courses.quiz.audioPlaysUsedUp", { max: maxPlays })}
        </Typography>
      </Stack>
      {error ? (
        <Typography variant="caption" sx={{ color: "error.main", mt: 0.5, display: "block" }}>
          {error}
        </Typography>
      ) : null}
    </Box>
  );
}
