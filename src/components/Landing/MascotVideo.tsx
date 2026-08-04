// ─── MascotVideo — the landing mascot clip ───────────────────────────────────
// Plays the clip (autoplay, muted). Falls back to `fallbackSrc` if the file is
// missing (the default landing passes its weather-selected clip with the brand
// default as fallback; brand landings pass their own clip — D-154), and pauses
// on the first frame when the visitor prefers reduced motion.
//
// Rendered client-only (after mount): media-zoom browser extensions mutate
// <video> attributes before React hydrates, which otherwise trips a hydration
// mismatch. Mounting on the client sidesteps that entirely.
"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_CLIP } from "./content";

/** MIME type from the clip extension (webm/mp4); mp4 default. */
function sourceType(src: string): string {
  return /\.webm(\?|$)/i.test(src) ? "video/webm" : "video/mp4";
}

export default function MascotVideo({
  src,
  fallbackSrc = DEFAULT_CLIP,
  label = "Mascot",
  onUnavailable,
}: {
  src: string;
  /** Clip to retry with when `src` fails; null = no retry. */
  fallbackSrc?: string | null;
  /** Accessible label for the clip. */
  label?: string;
  /** Called when the fallback ALSO fails — lets the parent swap in a static image. */
  onUnavailable?: () => void;
}) {
  const [current, setCurrent] = useState(src);
  const [mounted, setMounted] = useState(false);
  const [failed, setFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Follow the (weather-driven) src; reset so onError can fall back again.
  useEffect(() => {
    setCurrent(src);
    setFailed(false);
  }, [src]);

  // Respect reduced-motion: hold the first frame instead of playing.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      v.pause();
      return;
    }
    // `play()` is only promise-returning in newer engines — jsdom and older
    // Safari hand back `undefined`, and chaining `.catch` on that throws out of
    // the effect and unmounts whatever page embedded the clip.
    const started: unknown = v.play();
    if (started instanceof Promise) void started.catch(() => {});
  }, [current, mounted]);

  // Server (and first client render) render nothing; the sized parent reserves
  // the space, so the clip fades in without a layout shift.
  if (!mounted || failed) return null;

  return (
    <video
      key={current}
      ref={videoRef}
      autoPlay
      muted
      playsInline
      preload="auto"
      aria-label={label}
      onError={() => {
        if (fallbackSrc && current !== fallbackSrc) {
          setCurrent(fallbackSrc);
        } else {
          setFailed(true);
          onUnavailable?.();
        }
      }}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "contain",
        objectPosition: "center bottom",
        display: "block",
      }}
    >
      <source src={current} type={sourceType(current)} />
    </video>
  );
}
