"use client";

import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  AspectRatioIcon,
  FlipIcon,
  MinusIcon,
  PlusIcon,
  RotateLeftIcon,
  RotateRightIcon,
  SwapHorizontalIcon,
  TrashIcon,
} from "@/components/icons";
import { Box, Divider, IconButton, Paper, Slider, Tooltip, Typography } from "@mui/material";
import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import ContentImage from "@/components/content/ContentImage";
import {
  imageFrameSx,
  ROTATIONS,
  type ImageAlign,
  type ImageRotation,
} from "@/components/content/imageFrame";
import ImagePickerDialog from "@/components/Media/ImagePickerDialog";
import { useTranslation } from "@/contexts/LocaleContext";

interface ImageAttrs {
  src: string;
  alt?: string;
  caption?: string;
  rotation: ImageRotation;
  flipH: boolean;
  flipV: boolean;
  width: number;
  align: ImageAlign;
}

function rotate(current: ImageRotation, dir: 1 | -1): ImageRotation {
  const idx = ROTATIONS.indexOf(current);
  const next = (idx + dir + ROTATIONS.length) % ROTATIONS.length;
  return ROTATIONS[next];
}

const WIDTH_MIN = 20;
const WIDTH_MAX = 100;
const WIDTH_STEP = 2;

function clampWidth(v: number): number {
  return Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, v));
}

/** Floating per-image toolbar shown while the image node is selected. */
function ImageView({ node, selected, updateAttributes, deleteNode }: NodeViewProps) {
  const { t } = useTranslation();
  const attrs = node.attrs as ImageAttrs;
  const { src, alt, caption, rotation, flipH, flipV, width, align } = attrs;
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [resizeOpen, setResizeOpen] = useState(false);
  // While resizing we "pin" the toolbar to its current viewport coords (position:
  // fixed) so dragging the slider — which shrinks the image and would otherwise
  // drag the toolbar along — keeps the bar perfectly still under the cursor.
  const [pinned, setPinned] = useState<{ top: number; left: number } | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  // Reset transient toolbar state when the node is deselected (the NodeView stays
  // mounted, so state would otherwise persist into the next selection).
  useEffect(() => {
    if (!selected) {
      setResizeOpen(false);
      setPinned(null);
    }
  }, [selected]);

  const toggleResize = () => {
    if (resizeOpen) {
      setResizeOpen(false);
      setPinned(null);
      return;
    }
    const rect = toolbarRef.current?.getBoundingClientRect();
    if (rect) setPinned({ top: rect.top, left: rect.left });
    setResizeOpen(true);
  };

  // Keep the node selected when clicking a toolbar control (otherwise the
  // mouse-down clears the NodeSelection and the toolbar disappears mid-click).
  const hold = (e: React.MouseEvent) => e.preventDefault();

  // The frame (float + width) lives on the NodeViewWrapper itself so the node is
  // a real sibling of the surrounding paragraphs in the ProseMirror flow — that
  // is what lets text wrap around a left/right-aligned image inside the editor.
  const frameStyle: React.CSSProperties = {
    ...imageFrameSx(align, width),
    position: "relative",
  };

  const bumpWidth = (delta: number) => updateAttributes({ width: clampWidth(width + delta) });

  return (
    <NodeViewWrapper as="figure" style={frameStyle}>
      {src ? (
        <ContentImage
          src={src}
          alt={alt}
          caption={caption}
          rotation={rotation}
          flipH={flipH}
          flipV={flipV}
          selected={selected}
        />
      ) : null}

      {selected ? (
        <Paper
          ref={toolbarRef}
          elevation={6}
          contentEditable={false}
          onMouseDown={hold}
          sx={{
            // Sit ABOVE the image (not inside it) and keep the bar at its natural
            // size — never constrained to / shrinking with the image width.
            position: pinned ? "fixed" : "absolute",
            ...(pinned
              ? { top: pinned.top, left: pinned.left, transform: "none" }
              : { top: -8, left: "50%", transform: "translate(-50%, -100%)" }),
            display: "flex",
            flexDirection: "column",
            width: "max-content",
            maxWidth: "none",
            borderRadius: 2,
            overflow: "visible",
            zIndex: pinned ? 1200 : 5,
            bgcolor: "background.paper",
          }}
        >
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 0,
              px: 1.25,
              py: 0.75,
              flexWrap: "nowrap",
            }}
          >
            <Tooltip title={t("editor.imageMenu.alignLeft")}>
              <IconButton
                size="small"
                onClick={() => updateAttributes({ align: "left" })}
                sx={{ color: align === "left" ? "primary.main" : "text.secondary" }}
              >
                <AlignLeftIcon size={20} />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("editor.imageMenu.alignCenter")}>
              <IconButton
                size="small"
                onClick={() => updateAttributes({ align: "center" })}
                sx={{ color: align === "center" ? "primary.main" : "text.secondary" }}
              >
                <AlignCenterIcon size={20} />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("editor.imageMenu.alignRight")}>
              <IconButton
                size="small"
                onClick={() => updateAttributes({ align: "right" })}
                sx={{ color: align === "right" ? "primary.main" : "text.secondary" }}
              >
                <AlignRightIcon size={20} />
              </IconButton>
            </Tooltip>
            <Sep />
            <Tooltip title={t("editor.imageMenu.rotateLeft")}>
              <IconButton
                size="small"
                onClick={() => updateAttributes({ rotation: rotate(rotation, -1) })}
              >
                <RotateLeftIcon size={20} />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("editor.imageMenu.rotateRight")}>
              <IconButton
                size="small"
                onClick={() => updateAttributes({ rotation: rotate(rotation, 1) })}
              >
                <RotateRightIcon size={20} />
              </IconButton>
            </Tooltip>
            <Sep />
            <Tooltip title={t("editor.imageMenu.flipHorizontal")}>
              <IconButton
                size="small"
                onClick={() => updateAttributes({ flipH: !flipH })}
                sx={{ color: flipH ? "primary.main" : "text.secondary" }}
              >
                <FlipIcon size={20} />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("editor.imageMenu.flipVertical")}>
              <IconButton
                size="small"
                onClick={() => updateAttributes({ flipV: !flipV })}
                sx={{ color: flipV ? "primary.main" : "text.secondary" }}
              >
                <FlipIcon size={20} sx={{ transform: "rotate(90deg)" }} />
              </IconButton>
            </Tooltip>
            <Sep />
            <Tooltip title={t("editor.imageMenu.resize")}>
              <IconButton
                size="small"
                onClick={toggleResize}
                sx={{ color: resizeOpen ? "primary.main" : "text.secondary" }}
              >
                <AspectRatioIcon size={20} />
              </IconButton>
            </Tooltip>
            <Tooltip title={t("editor.imageMenu.replace")}>
              <IconButton size="small" onClick={() => setReplaceOpen(true)}>
                <SwapHorizontalIcon size={20} />
              </IconButton>
            </Tooltip>
            <Sep />
            <Tooltip title={t("editor.imageMenu.delete")}>
              <IconButton size="small" color="error" onClick={() => deleteNode()}>
                <TrashIcon size={20} />
              </IconButton>
            </Tooltip>
          </Box>

          {resizeOpen ? (
            <Box
              sx={{
                px: 1.25,
                pt: 0.75,
                pb: 1.25,
                borderTop: "1px solid",
                borderColor: "divider",
              }}
            >
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 700, display: "block", textAlign: "center", mb: 1 }}
              >
                {t("editor.imageMenu.width")} — {Math.round(width)}%
              </Typography>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 0.5,
                }}
              >
                <Tooltip title={t("editor.imageMenu.decreaseWidth")}>
                  <span>
                    <IconButton
                      size="small"
                      onClick={() => bumpWidth(-WIDTH_STEP)}
                      disabled={width <= WIDTH_MIN}
                      aria-label={t("editor.imageMenu.decreaseWidth")}
                    >
                      <MinusIcon size={20} />
                    </IconButton>
                  </span>
                </Tooltip>
                <Slider
                  aria-label={t("editor.imageMenu.resize")}
                  value={width}
                  min={WIDTH_MIN}
                  max={WIDTH_MAX}
                  step={WIDTH_STEP}
                  size="small"
                  valueLabelDisplay="auto"
                  valueLabelFormat={(v) => `${v}%`}
                  onChange={(_, v) => {
                    /* v8 ignore next -- this Slider has a single thumb (one
                       `value` number, not a [min,max] range), so MUI never
                       invokes onChange with an array value */
                    const next = Array.isArray(v) ? v[0] : v;
                    updateAttributes({ width: clampWidth(next) });
                  }}
                  sx={{ width: 168, mx: 0.5 }}
                />
                <Tooltip title={t("editor.imageMenu.increaseWidth")}>
                  <span>
                    <IconButton
                      size="small"
                      onClick={() => bumpWidth(WIDTH_STEP)}
                      disabled={width >= WIDTH_MAX}
                      aria-label={t("editor.imageMenu.increaseWidth")}
                    >
                      <PlusIcon size={20} />
                    </IconButton>
                  </span>
                </Tooltip>
              </Box>
            </Box>
          ) : null}
        </Paper>
      ) : null}

      <ImagePickerDialog
        open={replaceOpen}
        onClose={() => setReplaceOpen(false)}
        withMeta
        confirmLabel={t("editor.imageMenu.replace")}
        onSelect={(img) => {
          // Keep the existing alt/caption unless the dialog provided new text.
          updateAttributes({
            src: img.url,
            alt: img.alt || alt,
            caption: img.caption || caption,
          });
          setReplaceOpen(false);
        }}
      />
    </NodeViewWrapper>
  );
}

function Sep() {
  return (
    <Divider
      orientation="vertical"
      sx={{ height: 20, alignSelf: "center", mx: 0.5, borderColor: "divider" }}
    />
  );
}

/** Atomic image block with caption + transforms + wrap alignment. Insert via `insertContent({type:"contentImage", attrs})`. */
export const ImageNode = Node.create({
  name: "contentImage",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: "" },
      alt: { default: "" },
      caption: { default: "" },
      rotation: {
        default: 0,
        parseHTML: (el) => Number(el.getAttribute("data-rotation")) || 0,
        renderHTML: (attrs) => {
          /* v8 ignore next -- defensive: the `rotation` attr's schema default
             is `0`, so attrs.rotation is always a resolved number here */
          const rotation = attrs.rotation ?? 0;
          return { "data-rotation": String(rotation) };
        },
      },
      flipH: {
        default: false,
        parseHTML: (el) => el.getAttribute("data-flip-h") === "true",
        renderHTML: (attrs) => ({ "data-flip-h": String(Boolean(attrs.flipH)) }),
      },
      flipV: {
        default: false,
        parseHTML: (el) => el.getAttribute("data-flip-v") === "true",
        renderHTML: (attrs) => ({ "data-flip-v": String(Boolean(attrs.flipV)) }),
      },
      width: {
        default: 100,
        parseHTML: (el) => Number(el.getAttribute("data-width")) || 100,
        renderHTML: (attrs) => {
          /* v8 ignore next -- defensive: the `width` attr's schema default is
             `100`, so attrs.width is always a resolved number here */
          const width = attrs.width ?? 100;
          return { "data-width": String(width) };
        },
      },
      align: {
        default: "center",
        parseHTML: (el) => el.getAttribute("data-align") || "center",
        renderHTML: (attrs) => {
          /* v8 ignore next -- defensive: the `align` attr's schema default is
             `"center"`, so attrs.align is always a resolved string here */
          const align = attrs.align ?? "center";
          return { "data-align": String(align) };
        },
      },
    };
  },
  parseHTML() {
    return [{ tag: "img[src]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["img", mergeAttributes(HTMLAttributes)];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});
