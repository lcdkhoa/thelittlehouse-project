"use client";

import { Box } from "@mui/material";
import { useEffect, useState } from "react";

/**
 * A one-shot celebratory confetti burst for a passed quiz (D-220).
 *
 * Self-contained (no external lib, CSP-safe): a fixed, pointer-events-none overlay
 * of small coloured pieces that fall + fade via CSS keyframes, then unmount. Purely
 * decorative, so it is `aria-hidden` and — crucially — renders NOTHING when the
 * viewer prefers reduced motion. Positions are derived from each piece's index (no
 * Math.random), so the burst is deterministic and testable.
 */
export default function QuizConfetti({
  active,
  onDone,
  pieces = 42,
}: {
  active: boolean;
  onDone?: () => void;
  pieces?: number;
}) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!active) return;
    // Respect the user's motion preference — no burst at all.
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduce) {
      onDone?.();
      return;
    }
    setShow(true);
    const timer = setTimeout(() => {
      setShow(false);
      onDone?.();
    }, 2000);
    return () => clearTimeout(timer);
  }, [active, onDone]);

  if (!show) return null;

  // Five brand tones, cycled across pieces so the burst reads as the palette.
  const tones = ["primary.main", "secondary.main", "success.main", "warning.main", "info.main"];

  return (
    <Box
      aria-hidden
      data-testid="quiz-confetti"
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: (theme) => theme.zIndex.tooltip + 1,
        pointerEvents: "none",
        overflow: "hidden",
        "@keyframes lh-confetti-fall": {
          "0%": { transform: "translateY(-12vh) rotate(0deg)", opacity: 0 },
          "12%": { opacity: 1 },
          "100%": { transform: "translateY(108vh) rotate(720deg)", opacity: 0 },
        },
        "@media (prefers-reduced-motion: reduce)": { display: "none" },
      }}
    >
      {Array.from({ length: pieces }).map((_, i) => {
        // Spread pieces across the width and stagger their fall from the index —
        // deterministic, no randomness.
        const left = (i * 97) % 100;
        const delay = (i % 7) * 0.08;
        const duration = 1.3 + ((i * 13) % 60) / 100; // 1.3s–1.9s
        const size = 7 + (i % 4) * 2; // 7–13px
        const round = i % 3 === 0;
        return (
          <Box
            key={i}
            sx={{
              position: "absolute",
              top: 0,
              left: `${left}%`,
              width: size,
              height: round ? size : size * 0.5,
              borderRadius: round ? "50%" : "1px",
              bgcolor: tones[i % tones.length],
              animation: `lh-confetti-fall ${duration}s ${delay}s ease-in forwards`,
            }}
          />
        );
      })}
    </Box>
  );
}
