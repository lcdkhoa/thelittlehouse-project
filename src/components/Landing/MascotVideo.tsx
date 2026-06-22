// ─── MascotVideo — the looping character clip ────────────────────────────────
// Plays the weather-selected clip (autoplay, muted, looping). Falls back to the
// default clip if a condition-specific file is missing, and pauses on the first
// frame when the visitor prefers reduced motion.
"use client";

import { Box } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_CLIP } from "./content";

export default function MascotVideo({ src }: { src: string }) {
  const [current, setCurrent] = useState(src);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Follow the weather-driven src; reset so onError can fall back again.
  useEffect(() => {
    setCurrent(src);
  }, [src]);

  // Respect reduced-motion: hold the first frame instead of looping.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) v.pause();
    else void v.play().catch(() => {});
  }, [current]);

  return (
    <Box
      key={current}
      ref={videoRef}
      component="video"
      autoPlay
      muted
      playsInline
      preload="auto"
      aria-label="Little House mascot"
      onError={() => {
        if (current !== DEFAULT_CLIP) setCurrent(DEFAULT_CLIP);
      }}
      sx={{
        width: "100%",
        height: "100%",
        objectFit: "contain",
        objectPosition: "center bottom",
        display: "block",
      }}
    >
      <source src={current} type="video/mp4" width={300} height={200} />
    </Box>
  );
}
