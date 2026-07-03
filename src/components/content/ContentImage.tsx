"use client";

import { Box, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import type { ImageRotation } from "./imageFrame";

export type { ImageRotation } from "./imageFrame";

/**
 * Shared image block with caption — used by the editor NodeView and the player
 * renderer. Independent of the /learning module.
 *
 * The component fills 100% of its frame; the *frame* (width %, centering, and
 * float-based text wrapping) is supplied by the caller via `imageFrame.imageFrameSx`
 * (editor: the NodeViewWrapper style; player: a wrapper Box). Here we only handle
 * the image itself: rotation/flip transforms, the rounded frame chrome, the
 * caption, and the rotated-layout height fix.
 *
 * For 90°/270° rotation the visual bounding box swaps, so we measure the rendered
 * width + the image's natural aspect ratio and give the container the correct
 * height instead of letting the rotated image overflow / overlap the caption.
 */
export default function ContentImage({
  src,
  alt = "",
  caption,
  rotation = 0,
  flipH = false,
  flipV = false,
  selected = false,
}: {
  src: string;
  alt?: string;
  caption?: string;
  rotation?: ImageRotation;
  flipH?: boolean;
  flipV?: boolean;
  selected?: boolean;
}) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const [slotW, setSlotW] = useState(0);
  // natural aspect ratio = height / width
  const [aspect, setAspect] = useState<number | null>(null);

  const quarterTurned = rotation === 90 || rotation === 270;

  // Only measure the slot while the image is quarter-turned (the only case whose
  // layout depends on the rendered width). Avoids a ResizeObserver otherwise.
  useEffect(() => {
    const el = slotRef.current;
    if (!el || !quarterTurned) return;
    const update = () => setSlotW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [quarterTurned]);

  // CSS applies transforms right-to-left, so listing flips before the rotation
  // flips the already-rotated image (intuitive "fix orientation then mirror").
  const transform =
    [flipH ? "scaleX(-1)" : "", flipV ? "scaleY(-1)" : "", rotation ? `rotate(${rotation}deg)` : ""]
      .filter(Boolean)
      .join(" ") || undefined;

  let slotHeight: number | undefined;
  let imgSx: Record<string, unknown>;
  if (quarterTurned && aspect && slotW) {
    // Display the (pre-rotation) image so that after a 90°/270° turn its visual
    // width fills the slot: rotated-width = pre-rotation height = slotW.
    const displayHeight = slotW;
    const displayWidth = slotW / aspect;
    slotHeight = displayWidth; // rotated-height = pre-rotation width
    imgSx = {
      position: "absolute",
      top: "50%",
      left: "50%",
      width: displayWidth,
      height: displayHeight,
      transform: `translate(-50%, -50%) ${transform ?? ""}`.trim(),
      objectFit: "contain",
    };
  } else {
    imgSx = {
      display: "block",
      width: "100%",
      height: "auto",
      objectFit: "contain",
      transform,
      transformOrigin: "center",
    };
  }

  return (
    <Box sx={{ position: "relative", width: "100%" }}>
      <Box
        ref={slotRef}
        sx={(theme) => {
          const channel = (theme.vars || theme).palette.primary.mainChannel;
          return {
            position: "relative",
            width: "100%",
            height: slotHeight,
            borderRadius: 3,
            overflow: "hidden",
            outline: selected ? "2px solid" : "none",
            outlineColor: "primary.main",
            transition: "outline-color 120ms ease",
            border: `1px solid rgba(${channel} / 0.18)`,
            boxShadow: `0 10px 30px rgba(${channel} / 0.06)`,
            ...theme.applyStyles("dark", {
              boxShadow: "0 10px 30px rgba(0,0,0,0.3)",
            }),
          };
        }}
      >
        <Box
          component="img"
          src={src}
          alt={alt}
          loading="lazy"
          onLoad={(e) => {
            const img = e.currentTarget as HTMLImageElement;
            if (img.naturalWidth) setAspect(img.naturalHeight / img.naturalWidth);
          }}
          sx={imgSx}
        />
      </Box>
      {caption ? (
        <Box component="figcaption" sx={{ mt: 1.5, px: 1, textAlign: "center" }}>
          <Typography
            variant="caption"
            sx={{
              fontStyle: "italic",
              color: "text.secondary",
              fontSize: "0.85rem",
              lineHeight: 1.5,
            }}
          >
            {caption}
          </Typography>
        </Box>
      ) : null}
    </Box>
  );
}
