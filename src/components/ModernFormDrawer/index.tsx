"use client";

import { XIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { Box, Drawer, IconButton, Stack, Typography } from "@mui/material";
import { useId, type ReactNode } from "react";

/**
 * ModernFormDrawer — the shared right-side form drawer used across course
 * authoring (course details, lesson details, …). Three regions, like
 * ModernDialog but as a drawer: a sticky header (title + close), a scrolling
 * body, and an optional footer pinned to the bottom with a divider.
 *
 * Compose the body from `DrawerSection` (a titled group) plus, for each field,
 * `ModernTextField label + labelPlacement="above"` (inputs) or `ModernField`
 * (non-input groups), so every authoring drawer reads the same AND every field
 * carries a real accessible name (Đ-7 / D-384).
 */
export default function ModernFormDrawer({
  open,
  onClose,
  title,
  children,
  footer,
  headerAction,
  width = 520,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /**
   * Controls sitting left of the close button — e.g. prev/next when the drawer
   * steps through a list. Stays pinned while the body scrolls, which is the
   * point: a grader working down a queue must not have to scroll back up.
   */
  headerAction?: ReactNode;
  /** Drawer width on sm+ screens (px). Defaults to 520. */
  width?: number;
}) {
  const titleId = useId();
  const { t } = useTranslation();

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          "aria-labelledby": titleId,
          sx: {
            width: { xs: "100%", sm: width },
            maxWidth: "100%",
            p: 3,
            display: "flex",
            flexDirection: "column",
          },
        },
      }}
    >
      <Stack
        direction="row"
        sx={{ alignItems: "center", justifyContent: "space-between", mb: 2, flexShrink: 0 }}
      >
        <Typography id={titleId} variant="h5">
          {title}
        </Typography>
        <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, flexShrink: 0 }}>
          {headerAction}
          <IconButton aria-label={t("common.close")} onClick={onClose}>
            <XIcon />
          </IconButton>
        </Stack>
      </Stack>
      <Stack
        spacing={0}
        sx={{ flex: 1, overflowY: "auto", overflowX: "hidden", pt: 1, px: 0.5, pr: 1.5 }}
      >
        {children}
      </Stack>
      {footer ? (
        <Box sx={{ pt: 2, mt: 1, borderTop: "1px solid", borderColor: "divider", flexShrink: 0 }}>
          {footer}
        </Box>
      ) : null}
    </Drawer>
  );
}

/** A titled group of fields inside a form drawer (breaks long forms into parts).
 *  Eyebrow uses secondary.dark (earth/son brown) so section titles scan easily;
 *  a divider separates groups — omitted on the last section. */
export function DrawerSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box
      sx={{
        pb: 3.5,
        borderBottom: "1px solid",
        borderColor: "divider",
        "&:not(:first-of-type)": { pt: 3.5 },
        "&:last-child": { borderBottom: "none", pb: 0 },
      }}
    >
      <Typography
        variant="overline"
        sx={{
          letterSpacing: ".1em",
          fontWeight: 700,
          display: "block",
          mb: 1.5,
          color: "secondary.dark",
        }}
      >
        {title}
      </Typography>
      <Stack spacing={2}>{children}</Stack>
    </Box>
  );
}

// `FieldLabel` used to live here. Đ-7 (D-384) DELETED it: it rendered a bare
// `Typography`, so it looked like a label without ever being one — no
// `component="label"`, no `htmlFor`, and therefore no accessible name on the 49
// fields it sat above. Its replacements both associate for real:
//   - a labelable input → `ModernTextField label + labelPlacement="above"`
//     (`<label htmlFor>`, or `slotProps.select.labelId` when `select`)
//   - a non-labelable group → `ModernField` (`aria-labelledby`)
// Its `hint` prop moved onto both of those. Do not reintroduce it.
