"use client";

import { Box, Collapse, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { ChevronIcon, InfoIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { PLAYER_CARD_RADIUS_PX } from "@/lib/course-settings";

/**
 * The teacher-authored "Prompt / Instructions" body of a media lesson (D-275),
 * in a collapsible panel above the player (D-276).
 *
 * Open by default and NOT persisted: every lesson carries a different prompt, so
 * remembering "collapsed" across lessons would hide the next lesson's
 * instructions from a learner who never asked for that. The caller therefore
 * mounts this with `key={lessonId}` — a soft-nav to another lesson reopens it.
 *
 * Only rendered when the body is non-empty; the empty check belongs to the
 * caller (`isEmptyDoc`) so an unauthored lesson gets no chrome at all, not an
 * empty box a learner can pointlessly toggle.
 */
export default function LessonInstructions({
  children,
  bodyRef,
}: {
  children: React.ReactNode;
  /** Highlight-anchoring target, attached to the rendered body (see D-145). */
  bodyRef?: React.Ref<HTMLDivElement>;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const title = t("courses.player.instructionsTitle");

  return (
    <Box
      sx={{
        mb: 4,
        border: 1,
        borderColor: "divider",
        borderRadius: `${PLAYER_CARD_RADIUS_PX}px`,
        bgcolor: "background.paper",
        overflow: "hidden",
      }}
    >
      <Box
        component="button"
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        sx={{
          display: "block",
          width: "100%",
          textAlign: "left",
          border: 0,
          // Header sits on the panel's own white; the pine tint is spent on the
          // hover state instead of a permanent band. The badge below carries the
          // "this is information" signal, so the strip stays quiet next to the
          // lesson content it introduces.
          bgcolor: "transparent",
          cursor: "pointer",
          px: 2,
          py: 1.5,
          font: "inherit",
          color: "text.primary",
          "&:hover": { bgcolor: "primary.50" },
        }}
      >
        <Stack direction="row" sx={{ alignItems: "center", gap: 1.125 }}>
          {/* Rounded-square badge, the marker shape the design review settled on.
              No `title` on the icon → IconBase renders it aria-hidden, which is
              deliberate: the label beside it already names the panel, so an
              accessible name here would only be announced twice. */}
          <Box
            sx={{
              flexShrink: 0,
              width: 22,
              height: 22,
              borderRadius: "6px",
              display: "grid",
              placeItems: "center",
              bgcolor: "primary.100",
              color: "primary.700",
            }}
          >
            <InfoIcon size={14} />
          </Box>
          <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>
            {title}
          </Typography>
          {/* ChevronIcon points down at rest, so collapsed = down, open = up. */}
          <ChevronIcon
            size={18}
            sx={{
              color: "text.secondary",
              transition: "transform 160ms",
              transform: open ? "rotate(180deg)" : "none",
              "@media (prefers-reduced-motion: reduce)": { transition: "none" },
            }}
          />
        </Stack>
      </Box>
      {/* `unmountOnExit` is deliberately OFF: the body is already-loaded block
          JSON, so keeping it mounted costs nothing and avoids re-running the
          renderer (and losing in-body scroll) every time a learner toggles. */}
      <Collapse in={open}>
        {/* This box owns BOTH the padding and `bodyRef` (rather than the caller
            wrapping `children` in its own div) so that `& > :last-child` really
            addresses the last rendered block. With a wrapper in between it would
            match that wrapper and silently do nothing.
            `flow-root` contains tall floated images the same way the reading body
            does — otherwise they spill past the panel border. `pt` is required
            now that the header is a tinted band: renderDoc's paragraphs carry
            `mb` but no `mt`, so the first block would sit flush against it. The
            last block's bottom margin is zeroed rather than `pb` halved, because
            that block may be an image or table carrying no margin at all. */}
        <Box
          ref={bodyRef}
          sx={{ px: 2, pt: 2, pb: 2, display: "flow-root", "& > :last-child": { mb: 0 } }}
        >
          {children}
        </Box>
      </Collapse>
    </Box>
  );
}
