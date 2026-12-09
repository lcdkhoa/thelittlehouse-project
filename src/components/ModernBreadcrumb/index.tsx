"use client";

import { ButtonBase, Stack, Typography, type SxProps, type Theme } from "@mui/material";
import Link from "next/link";

// ─── ModernBreadcrumb — one breadcrumb anatomy for every page ────────────────
// Extracted from ModernPageHeader (which now renders it) so pages without a
// ModernPageHeader (course overview, instructor profile, editors…) share the same
// trail. Crumbs navigate via `href`; pass `onClick` instead when navigation
// must be intercepted (e.g. an editor's unsaved-changes guard). The last crumb
// is the current page and renders as plain text.

export interface Crumb {
  label: string;
  /** Omit on the current (last) crumb — it renders as plain text. */
  href?: string;
  /** Guarded navigation (e.g. dirty-check dialog); takes precedence over href. */
  onClick?: () => void;
}

const monoLabelSx = {
  fontFamily: "var(--font-mono)",
  fontSize: "var(--lh-text-xs)",
  fontWeight: 600,
  letterSpacing: "0.04em",
} as const;

const linkSx = {
  ...monoLabelSx,
  color: "text.secondary",
  textDecoration: "none",
  "&:hover": { color: "primary.main", textDecoration: "underline" },
} as const;

export default function ModernBreadcrumb({ items, sx }: { items: Crumb[]; sx?: SxProps<Theme> }) {
  if (items.length === 0) return null;
  return (
    <Stack
      component="nav"
      aria-label="breadcrumb"
      direction="row"
      sx={[
        { alignItems: "center", flexWrap: "wrap", gap: 0.75 },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {items.map((c, i) => {
        const last = i === items.length - 1;
        return (
          <Stack key={`${c.label}-${i}`} direction="row" sx={{ alignItems: "center", gap: 0.75 }}>
            {!last && c.onClick ? (
              <ButtonBase disableRipple onClick={c.onClick} sx={linkSx}>
                {c.label}
              </ButtonBase>
            ) : !last && c.href ? (
              <Typography component={Link} href={c.href} sx={linkSx}>
                {c.label}
              </Typography>
            ) : (
              <Typography
                aria-current={last ? "page" : undefined}
                sx={{ ...monoLabelSx, color: last ? "text.primary" : "text.secondary" }}
              >
                {c.label}
              </Typography>
            )}
            {!last ? (
              <Typography aria-hidden sx={{ ...monoLabelSx, color: "text.disabled" }}>
                /
              </Typography>
            ) : null}
          </Stack>
        );
      })}
    </Stack>
  );
}
