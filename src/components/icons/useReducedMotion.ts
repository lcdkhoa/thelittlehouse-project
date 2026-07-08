"use client";

import { useEffect, useState } from "react";

/**
 * Reports whether the user prefers reduced motion. SSR/jsdom-safe: returns
 * `false` until mounted (avoids hydration mismatch) and when `matchMedia` is
 * unavailable. Used by IconBase to suppress icon animations. Mirrors the
 * matchMedia pattern already used in Landing/MascotVideo.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (event: MediaQueryListEvent) => setReduced(event.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return reduced;
}
