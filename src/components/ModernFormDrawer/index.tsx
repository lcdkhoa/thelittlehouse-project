"use client";

import { Close } from "@mui/icons-material";
import { Box, Drawer, IconButton, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import ModernHelpTooltip from "@/components/ModernHelpTooltip";

/**
 * ModernFormDrawer — the shared right-side form drawer used across course
 * authoring (course details, lesson details, …). Three regions, like
 * ModernDialog but as a drawer: a sticky header (title + close), a scrolling
 * body, and an optional footer pinned to the bottom with a divider.
 *
 * Compose the body from `DrawerSection` (a titled group) and `FieldLabel`
 * (a label + info tooltip) so every authoring drawer reads the same.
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
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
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
        <Typography variant="h5">{title}</Typography>
        <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, flexShrink: 0 }}>
          {headerAction}
          <IconButton onClick={onClose}>
            <Close />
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
        "&:not(:first-child)": { pt: 3.5 },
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

/** Field label row with an optional info tooltip — pair above any drawer field. */
export function FieldLabel({
  label,
  required,
  hint,
}: {
  label: string;
  required?: boolean;
  hint?: string;
}) {
  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 0.75 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
        {label}
        {required ? (
          <Box component="span" sx={{ color: "error.main", ml: 0.25 }}>
            *
          </Box>
        ) : null}
      </Typography>
      {hint ? <ModernHelpTooltip title={hint} variant="info" bare ariaLabel={label} /> : null}
    </Stack>
  );
}
