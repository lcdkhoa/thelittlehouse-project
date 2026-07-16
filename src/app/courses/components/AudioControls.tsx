"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernButton from "@/components/ModernButton";

type TFn = (key: string, params?: Record<string, string | number>) => string;

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;

export interface AbLoop {
  a: number;
  b: number | null;
}

/**
 * Audio-only control strip (D-192): playback speed + A-B segment loop. Loop A/B
 * state is owned by the parent player (so its tick loop can seek back to A when
 * time ≥ B); this component just captures times and fires callbacks.
 */
export default function AudioControls({
  getTime,
  setRate,
  loop,
  onSetA,
  onSetB,
  onClearLoop,
  t,
}: {
  getTime: () => number;
  seekTo: (s: number) => void;
  setRate: (r: number) => void;
  loop: AbLoop | null;
  onSetA: (t: number) => void;
  onSetB: (t: number) => void;
  onClearLoop: () => void;
  t: TFn;
}) {
  const fmt = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={2}
      sx={{ mt: 1.5, alignItems: { sm: "center" }, flexWrap: "wrap" }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {t("courses.audio.speed")}
        </Typography>
        {SPEEDS.map((s) => (
          <ModernButton key={s} size="small" buttonVariant="secondary" onClick={() => setRate(s)}>
            {`${s}×`}
          </ModernButton>
        ))}
      </Box>

      <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
        <Typography variant="caption" sx={{ color: "text.secondary" }}>
          {t("courses.audio.loop")}
        </Typography>
        <ModernButton size="small" buttonVariant="secondary" onClick={() => onSetA(getTime())}>
          {t("courses.audio.setA")}
        </ModernButton>
        <ModernButton
          size="small"
          buttonVariant="secondary"
          disabled={!loop}
          onClick={() => onSetB(getTime())}
        >
          {t("courses.audio.setB")}
        </ModernButton>
        {loop ? (
          <>
            <Typography variant="caption">
              {fmt(loop.a)}
              {loop.b != null ? ` – ${fmt(loop.b)}` : ""}
            </Typography>
            <ModernButton size="small" buttonVariant="secondary" onClick={onClearLoop}>
              {t("courses.audio.clearLoop")}
            </ModernButton>
          </>
        ) : null}
      </Box>
    </Stack>
  );
}
