"use client";

import { Box, Stack, Typography, type SxProps, type Theme } from "@mui/material";
import ModernBreadcrumb, { type Crumb } from "@/components/ModernBreadcrumb";

// ─── PageHeader — one header anatomy for every page ──────────────────────────
// Client Component: it passes next/link `Link` as MUI `component={Link}` in the
// breadcrumb, which an RSC parent cannot hand to a Client Component (see D-19).
// Replaces the per-page mix of h2/h3 titles, ad-hoc "back to home" buttons and
// left/right action placement. Layout: optional breadcrumb (ModernBreadcrumb) →
// (eyebrow) + title (always h3) + subtitle on the left, primary action on the right.
// The subtitle is a quiet description line — NOT a boxed info alert. Reserve
// ModernAlert for status the reader must act on (design_philosophy §8.5).

export type { Crumb };

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Optional count rendered right after the title, inside the same h1. */
  count?: number | string;
  /** Small mono kicker above the title (e.g. a section/category label). */
  eyebrow?: string;
  breadcrumbs?: Crumb[];
  /** Primary action(s) shown on the right — a Button or cluster. */
  action?: React.ReactNode;
  /**
   * Vertical alignment of the action cluster against the title block.
   * Defaults to `"end"` (the historical look); `"start"` pins the actions to
   * the top edge — the §7 "đầu trang là nhóm nút hành động căn đỉnh" rule.
   */
  actionAlign?: "end" | "start";
  /**
   * Emblem rendered INLINE to the left of the title (e.g. a subject icon).
   * Deliberately not `action`: that slot is pinned to the right edge, so on a
   * wide shell it strands the glyph far from the words it belongs to.
   */
  icon?: React.ReactNode;
  sx?: SxProps<Theme>;
}

const monoLabelSx = {
  fontFamily: "var(--font-mono)",
  fontSize: "var(--lh-text-2xs)",
  fontWeight: 600,
  letterSpacing: "0.04em",
} as const;

export default function PageHeader({
  title,
  subtitle,
  count,
  eyebrow,
  breadcrumbs,
  action,
  actionAlign = "end",
  icon,
  sx,
}: PageHeaderProps) {
  const hasCount = count !== undefined && count !== null && count !== "";
  const countNode = hasCount ? (
    <Box
      component="span"
      sx={{
        ml: 1,
        fontSize: "var(--lh-text-sm)",
        fontWeight: 500,
        color: "text.secondary",
        fontFamily: "var(--font-body)",
      }}
    >
      {count}
    </Box>
  ) : null;

  return (
    <Box component="header" sx={{ mb: 4, ...sx }}>
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <ModernBreadcrumb items={breadcrumbs} sx={{ mb: 1.5 }} />
      ) : null}

      <Stack
        direction="row"
        data-testid="page-header-row"
        sx={{
          alignItems: actionAlign === "start" ? "flex-start" : "flex-end",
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
          {icon ? (
            <Stack direction="row" sx={{ alignItems: "center", gap: 1.25, minWidth: 0 }}>
              <Box sx={{ display: "flex", flexShrink: 0 }}>{icon}</Box>
              <Typography variant="h3" component="h1">
                {title}
                {countNode}
              </Typography>
            </Stack>
          ) : (
            <Typography variant="h3" component="h1">
              {title}
              {countNode}
            </Typography>
          )}
        </Box>
        {action ? <Box sx={{ flexShrink: 0 }}>{action}</Box> : null}
      </Stack>

      {/* Page description as a quiet muted line under the title — a description,
          not an alert. Kept to a readable measure so it doesn't run edge-to-edge. */}
      {subtitle ? (
        <Typography variant="body2" sx={{ color: "text.secondary", mt: 1, maxWidth: "68ch" }}>
          {subtitle}
        </Typography>
      ) : null}
    </Box>
  );
}
