// ─── MascotVideo — the weather-selected character clip ───────────────────────
// Plays the clip (autoplay, muted). Falls back to the default clip if a
// condition-specific file is missing, and pauses on the first frame when the
// visitor prefers reduced motion.
//
// Rendered client-only (after mount): media-zoom browser extensions mutate
// <video> attributes before React hydrates, which otherwise trips a hydration
// mismatch. Mounting on the client sidesteps that entirely.
"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_CLIP } from "./content";

export default function MascotVideo({ src }: { src: string }) {
  const [current, setCurrent] = useState(src);
  const [mounted, setMounted] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Follow the weather-driven src; reset so onError can fall back again.
  useEffect(() => {
    setCurrent(src);
  }, [src]);

  // Respect reduced-motion: hold the first frame instead of playing.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) v.pause();
    else void v.play().catch(() => {});
  }, [current, mounted]);

  // Server (and first client render) render nothing; the sized parent reserves
  // the space, so the clip fades in without a layout shift.
  if (!mounted) return null;

  return (
    <video
      key={current}
      ref={videoRef}
      autoPlay
      muted
      playsInline
      preload="auto"
      aria-label="Ngoi Nha Nho mascot"
      onError={() => {
        if (current !== DEFAULT_CLIP) setCurrent(DEFAULT_CLIP);
      }}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "contain",
        objectPosition: "center bottom",
        display: "block",
      }}
    >
      <source src={current} type="video/mp4" />
    </video>
  );
}
