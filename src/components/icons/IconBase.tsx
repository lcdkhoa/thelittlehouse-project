"use client";

import { Box } from "@mui/material";
import { keyframes } from "@mui/system";
import type { ReactNode } from "react";
import { useReducedMotion } from "./useReducedMotion";
import type { IconProps } from "./types";

// Flame flicker — matches the lookbook `flick` keyframes (transform-origin set below).
const flick = keyframes`
  0%, 100% { transform: scale(1) rotate(-1deg); }
  50% { transform: scale(1.12) rotate(1.5deg); }
`;

// Self-drawing stroke — matches the lookbook `draw` keyframes (targets [data-draw]).
const draw = keyframes`
  to { stroke-dashoffset: 0; }
`;

/**
 * IconBase — shared primitive behind every Nhà Nhỏ line icon. 24×24, stroke 2,
 * round caps/joins, `stroke: currentColor` so color comes from the consumer's
 * `sx`/`color` (never hardcoded). `animate` runs a CSS keyframe animation that
 * is suppressed under `prefers-reduced-motion`. Per-icon components pass their
 * exact inner SVG markup as children. See docs/design_philosophy.md (Icon system).
 */
export default function IconBase({
  size = 24,
  title,
  animate,
  className,
  sx,
  "data-testid": dataTestId,
  children,
}: IconProps & { children: ReactNode }) {
  const reduced = useReducedMotion();
  const effectiveAnimate = reduced ? undefined : animate;

  return (
    <Box
      component="svg"
      className={className}
      data-testid={dataTestId}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      focusable="false"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      data-animate={effectiveAnimate}
      sx={[
        {
          display: "inline-block",
          flexShrink: 0,
          verticalAlign: "-0.125em",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: 2,
          strokeLinecap: "round",
          strokeLinejoin: "round",
          // A [data-dot] element is a solid dot, never a ring. Centralised here
          // because six glyphs used to draw dots as bare <circle r="1.3"/>, which
          // inherits the 2-unit stroke and renders a Ø4.6 ring with a pinhole
          // centre instead of a Ø2.6 dot (see geometry.test.ts).
          "& [data-dot]": { fill: "currentColor", stroke: "none" },
        },
        effectiveAnimate === "flicker" && {
          transformOrigin: "center bottom",
          animation: `${flick} 1.6s ease-in-out infinite`,
        },
        effectiveAnimate === "draw" && {
          // The dash values below are in *user units*, so every [data-draw] path
          // must also carry pathLength={24} to rescale its own length onto that
          // 24-unit scale. Without it the dash maths depends on the path's real
          // length: a 20-unit tick finishes drawing early, and a path longer than
          // 24 (HeadphonesIcon's 29-unit headband) keeps a permanent gap once the
          // animation ends, because the dash is shorter than the path it covers.
          "& [data-draw]": {
            strokeDasharray: 24,
            strokeDashoffset: 24,
            animation: `${draw} 0.4s ease forwards`,
          },
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </Box>
  );
}
