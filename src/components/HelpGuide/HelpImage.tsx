"use client";

import NextImage from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { Box, ButtonBase, Modal, Stack } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import { useTranslation } from "@/contexts/LocaleContext";
import { useReducedMotion } from "@/components/icons/useReducedMotion";
import { IMAGE_EXISTS } from "./imageExists.generated";
import { IMAGE_SPOTS } from "./imageSpots.generated";

interface HelpImageProps {
  /** Path under /images/help/<locale>, without the extension — e.g. "quiz/question-type-picker". */
  src: string;
  alt: string;
}

const FALLBACK_LOCALE = "vi";
const REVEAL_THRESHOLD = 0.4;

/** The three muted dots of the window frame's title bar. */
function WindowDots() {
  return (
    <Stack direction="row" sx={{ gap: 0.625, px: 1.5, py: 1 }}>
      {[0, 1, 2].map((dot) => (
        <Box key={dot} sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: "divider" }} />
      ))}
    </Stack>
  );
}

/**
 * Resolves `src` (a bare "<group>/<id>" path) against the active locale,
 * falling back to the Vietnamese capture when the current locale has no
 * screenshot of its own yet. `IMAGE_EXISTS` is generated from disk (see
 * scripts/generate-help-image-exists.ts) so this never needs a client-side
 * 404 round-trip to discover a missing file.
 */
function resolveImageKey(src: string, locale: string): string {
  const localized = `${locale}/${src}`;
  return IMAGE_EXISTS.has(localized) ? localized : `${FALLBACK_LOCALE}/${src}`;
}

/**
 * A help screenshot in an app-window frame — the visual signature of the guide.
 * When the surrounding <Step> names a specific control, a spotlight mask rings
 * it — coordinates come from `imageSpots.generated.ts`, captured from the live
 * element at screenshot time, never hand-typed. The spotlight fades/scales in
 * once, the first time the image scrolls into view. Clicking always enlarges
 * the full, unmasked screenshot, since UI text in a screenshot is small.
 */
export default function HelpImage({ src, alt }: HelpImageProps) {
  const { t, locale } = useTranslation();
  const theme = useTheme();
  const reducedMotion = useReducedMotion();
  const maskId = useId();
  const [isZoomed, setIsZoomed] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const resolvedKey = resolveImageKey(src, locale);
  const source = `/images/help/${resolvedKey}.png`;
  const spots = IMAGE_SPOTS[resolvedKey] ?? [];
  const hasSpots = spots.length > 0;
  const animate = hasSpots && !reducedMotion;

  useEffect(() => {
    if (!hasSpots) return;
    if (reducedMotion) {
      setRevealed(true);
      return;
    }
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setRevealed(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: REVEAL_THRESHOLD },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasSpots, reducedMotion]);

  const showSpotlight = hasSpots && revealed;
  const originSpot = spots[0];
  const transformOrigin = originSpot
    ? `${(originSpot.x + originSpot.w / 2) * 100}% ${(originSpot.y + originSpot.h / 2) * 100}%`
    : "50% 50%";

  return (
    <>
      <ButtonBase
        onClick={() => setIsZoomed(true)}
        aria-label={t("help.image.zoom")}
        sx={{
          display: "block",
          width: "100%",
          my: 2,
          borderRadius: 2.5,
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
          overflow: "hidden",
          textAlign: "left",
          transition: (theme) => theme.transitions.create("border-color"),
          "&:hover": { borderColor: "primary.main" },
        }}
      >
        <Box sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
          <WindowDots />
        </Box>
        <Box
          ref={containerRef}
          sx={{ position: "relative", width: "100%", aspectRatio: "16 / 10", overflow: "hidden" }}
        >
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              transform: animate && showSpotlight ? "scale(1.06)" : "scale(1)",
              transformOrigin,
              transition: animate
                ? theme.transitions.create("transform", { duration: 700 })
                : "none",
            }}
          >
            <NextImage
              src={source}
              alt={alt}
              fill
              sizes="(max-width: 900px) 100vw, 1040px"
              style={{ objectFit: "cover" }}
            />
          </Box>
          {hasSpots ? (
            <Box
              component="svg"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              data-testid="help-image-spotlight"
              sx={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                opacity: showSpotlight ? 1 : 0,
                transition: animate
                  ? theme.transitions.create("opacity", { duration: 700 })
                  : "none",
                pointerEvents: "none",
              }}
            >
              <mask id={maskId}>
                <rect x={0} y={0} width={100} height={100} fill="white" />
                {spots.map((spot, i) => (
                  <rect
                    key={i}
                    x={spot.x * 100}
                    y={spot.y * 100}
                    width={spot.w * 100}
                    height={spot.h * 100}
                    rx={1}
                    fill="black"
                  />
                ))}
              </mask>
              <rect
                x={0}
                y={0}
                width={100}
                height={100}
                fill={alpha(theme.palette.common.black, 0.55)}
                mask={`url(#${maskId})`}
              />
              {spots.map((spot, i) => (
                <rect
                  key={i}
                  x={spot.x * 100}
                  y={spot.y * 100}
                  width={spot.w * 100}
                  height={spot.h * 100}
                  rx={1}
                  fill="none"
                  stroke={theme.palette.primary.main}
                  strokeWidth={0.6}
                />
              ))}
              {spots.length > 1
                ? spots.map((spot, i) => (
                    <g key={i} transform={`translate(${spot.x * 100}, ${spot.y * 100})`}>
                      <circle cx={2.4} cy={2.4} r={2.4} fill={theme.palette.primary.main} />
                      <text
                        x={2.4}
                        y={2.4}
                        fontSize={2.8}
                        fontWeight={800}
                        fill={theme.palette.primary.contrastText}
                        textAnchor="middle"
                        dominantBaseline="central"
                      >
                        {i + 1}
                      </text>
                    </g>
                  ))
                : null}
            </Box>
          ) : null}
        </Box>
      </ButtonBase>

      <Modal
        open={isZoomed}
        onClose={() => setIsZoomed(false)}
        aria-label={t("help.image.preview")}
        aria-modal={true}
        role="dialog"
      >
        <Box
          onClick={() => setIsZoomed(false)}
          sx={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            p: { xs: 2, md: 6 },
          }}
        >
          <Box sx={{ position: "relative", width: "100%", maxWidth: 1400, aspectRatio: "16 / 10" }}>
            <NextImage src={source} alt={alt} fill sizes="100vw" style={{ objectFit: "contain" }} />
          </Box>
        </Box>
      </Modal>
    </>
  );
}
