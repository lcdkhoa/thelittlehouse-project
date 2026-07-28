"use client";

import { Box, Collapse, Stack, Typography } from "@mui/material";
import { useState } from "react";
import { ChevronIcon } from "@/components/icons";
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
export default function LessonInstructions({ children }: { children: React.ReactNode }) {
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
          bgcolor: "transparent",
          cursor: "pointer",
          px: 2,
          py: 1.25,
          font: "inherit",
          color: "text.primary",
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>
            {title}
          </Typography>
          <ChevronIcon
            size={18}
            sx={{
              color: "text.secondary",
              transition: "transform 160ms",
              transform: open ? "none" : "rotate(-90deg)",
              "@media (prefers-reduced-motion: reduce)": { transition: "none" },
            }}
          />
        </Stack>
      </Box>
      {/* `unmountOnExit` is deliberately OFF: the body is already-loaded block
          JSON, so keeping it mounted costs nothing and avoids re-running the
          renderer (and losing in-body scroll) every time a learner toggles. */}
      <Collapse in={open}>
        {/* `flow-root` contains tall floated images the same way the reading
            body does — otherwise they spill past the panel border. */}
        <Box sx={{ px: 2, pb: 2, display: "flow-root" }}>{children}</Box>
      </Collapse>
    </Box>
  );
}
