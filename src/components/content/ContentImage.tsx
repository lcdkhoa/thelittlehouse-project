"use client";

import { Box, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import type { ImageRotation } from "./imageFrame";
import { useTrashedMedia } from "./TrashedMediaContext";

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
  const { t } = useTranslation();
  // Thùng rác media (spec 2026-08-08 §5.4): bề mặt quyết định cách vẽ — player
  // ẩn hẳn, editor giữ ảnh và dán nhãn. Doc KHÔNG bao giờ bị sửa; hook chỉ đọc.
  const trashState = useTrashedMedia(src);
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

  // Bề mặt player: tệp đã vào thùng rác ⇒ ô trống trung tính thay cho ảnh. Chú
  // thích của giáo viên vẫn giữ (đó là chữ họ viết, không phải tệp đã xoá).
  if (trashState === "hide") {
    return (
      <Box sx={{ position: "relative", width: "100%" }}>
        <Box
          sx={{
            border: "1px dashed",
            borderColor: "divider",
            borderRadius: 3,
            py: 4,
            px: 2,
            textAlign: "center",
            color: "text.secondary",
          }}
        >
          <Typography variant="body2">{t("content.imageUnavailable")}</Typography>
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

  return (
    <Box sx={{ position: "relative", width: "100%" }}>
      {/* Bề mặt editor: giữ nguyên ảnh (giáo viên phải thấy mình đang mất gì)
          và dán nhãn để họ biết tệp đang chờ purge. */}
      {trashState === "badge" ? (
        <Typography
          variant="caption"
          sx={{
            display: "block",
            mb: 0.5,
            px: 1,
            py: 0.25,
            borderRadius: 1,
            bgcolor: "warning.light",
            color: "warning.contrastText",
            textAlign: "center",
            fontWeight: 600,
          }}
        >
          {t("content.imageInTrash")}
        </Typography>
      ) : null}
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
