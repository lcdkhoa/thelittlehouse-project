"use client";

import { Box, Stack, Typography, type SxProps, type Theme } from "@mui/material";
import Link from "next/link";
import ModernAlert from "@/components/ModernAlert";

// ─── PageHeader — one header anatomy for every page ──────────────────────────
// Client Component: it passes next/link `Link` as MUI `component={Link}` in the
// breadcrumb, which an RSC parent cannot hand to a Client Component (see D-19).
// Replaces the per-page mix of h2/h3 titles, ad-hoc "back to home" buttons and
// left/right action placement. Layout: optional breadcrumb → (eyebrow) + title
// (always h3) + subtitle on the left, primary action on the right.

export interface Crumb {
  label: string;
  /** Omit on the current (last) crumb — it renders as plain text. */
  href?: string;
}

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Small mono kicker above the title (e.g. a section/category label). */
  eyebrow?: string;
  breadcrumbs?: Crumb[];
  /** Primary action(s) shown on the right — a Button or cluster. */
  action?: React.ReactNode;
  sx?: SxProps<Theme>;
}

const monoLabelSx = {
  fontFamily: "var(--font-mono)",
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: "0.04em",
} as const;

export default function PageHeader({
  title,
  subtitle,
  eyebrow,
  breadcrumbs,
  action,
  sx,
}: PageHeaderProps) {
  return (
    <Box component="header" sx={{ mb: 4, ...sx }}>
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <Stack
          direction="row"
          aria-label="breadcrumb"
          sx={{ alignItems: "center", flexWrap: "wrap", gap: 0.75, mb: 1.5 }}
        >
          {breadcrumbs.map((c, i) => {
            const last = i === breadcrumbs.length - 1;
            return (
              <Stack
                key={`${c.label}-${i}`}
                direction="row"
                sx={{ alignItems: "center", gap: 0.75 }}
              >
                {c.href && !last ? (
                  <Typography
                    component={Link}
                    href={c.href}
                    sx={{
                      ...monoLabelSx,
                      color: "text.secondary",
                      textDecoration: "none",
                      "&:hover": { color: "primary.main", textDecoration: "underline" },
                    }}
                  >
                    {c.label}
                  </Typography>
                ) : (
                  <Typography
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
      ) : null}

      <Stack
        direction="row"
        sx={{
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 2,
          flexWrap: "wrap",
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          {eyebrow ? (
            <Typography
              component="span"
              sx={{
                ...monoLabelSx,
                display: "block",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                color: "secondary.dark",
                mb: 1,
              }}
            >
              {eyebrow}
            </Typography>
          ) : null}
          <Typography variant="h3" component="h1">
            {title}
          </Typography>
        </Box>
        {action ? <Box sx={{ flexShrink: 0 }}>{action}</Box> : null}
      </Stack>

      {/* Page description rendered as an inline info banner (ModernAlert) for a
          consistent treatment across every screen. */}
      {subtitle ? (
        <ModernAlert severity="info" sx={{ mt: 2 }}>
          {subtitle}
        </ModernAlert>
      ) : null}
    </Box>
  );
}
