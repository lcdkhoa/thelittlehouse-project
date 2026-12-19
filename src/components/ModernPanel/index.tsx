"use client";

import { Box, Stack, Typography, type SxProps, type Theme } from "@mui/material";
import type { ReactNode } from "react";

// ─── ModernPanel — the one framed content surface ────────────────────────────
// Formalizes the "Card có header" pattern (design_philosophy §10) that pages
// used to hand-roll with <Paper> + a Typography title row. A bordered paper
// surface on the linen page so content is always *grounded* — never a naked
// card floating in the void (the "no outer background" complaint).
//
// Anatomy: [ header: title · count · action ] → (optional toolbar) → body.
// Wrap a page's major sections in this instead of a bare <Paper>/<Box>. For a
// table body pass `bodyPadding={false}` and render <ModernTable flush> so the
// panel border is the single frame (no nested double border).

interface ModernPanelProps {
  /** Header title (display font). Omit for a plain framed surface with no header. */
  title?: ReactNode;
  /** Muted count/meta beside the title, e.g. "3 gói" or "1 / 1". Tabular figures. */
  count?: ReactNode;
  /** Right-aligned header action — a ModernButton or small cluster. */
  action?: ReactNode;
  /** Secondary description under the title (e.g. a matrix hint). */
  description?: ReactNode;
  /** Toolbar row (search / filters) between the header and the body. */
  toolbar?: ReactNode;
  /** Body padding. Default true; pass false for flush content like a table. */
  bodyPadding?: boolean;
  children: ReactNode;
  /** Rendered element for the panel root — defaults to <section>. */
  component?: React.ElementType;
  sx?: SxProps<Theme>;
}

export default function ModernPanel({
  title,
  count,
  action,
  description,
  toolbar,
  bodyPadding = true,
  children,
  component = "section",
  sx,
}: ModernPanelProps) {
  const hasHeader = title != null || action != null;

  return (
    <Box
      component={component}
      sx={[
        {
          backgroundColor: "var(--lh-card-bg, var(--lh-surface-card))",
          border:
            "var(--lh-card-border-w, 1px) solid var(--lh-card-border-c, var(--lh-border-subtle))",
          boxShadow: "var(--lh-card-shadow, none)",
          borderRadius: "var(--lh-radius-md)",
          overflow: "hidden",
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {hasHeader ? (
        <Box
          sx={{
            px: { xs: 2, sm: 2.5 },
            py: 1.75,
            borderBottom: "1px solid",
            borderColor: "divider",
            backgroundColor: "background.body",
          }}
        >
          <Stack
            direction="row"
            sx={{ alignItems: "center", justifyContent: "space-between", gap: 2 }}
          >
            <Stack direction="row" sx={{ alignItems: "baseline", gap: 1, minWidth: 0 }}>
              {title != null ? (
                <Typography
                  component="h2"
                  sx={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 600,
                    fontSize: "1.05rem",
                    lineHeight: 1.3,
                    color: "text.primary",
                    minWidth: 0,
                  }}
                >
                  {title}
                </Typography>
              ) : null}
              {count != null ? (
                <Typography
                  component="span"
                  sx={{
                    fontSize: "var(--lh-text-sm)",
                    color: "text.secondary",
                    fontVariantNumeric: "tabular-nums",
                    flexShrink: 0,
                  }}
                >
                  {count}
                </Typography>
              ) : null}
            </Stack>
            {action != null ? <Box sx={{ flexShrink: 0 }}>{action}</Box> : null}
          </Stack>
          {description != null ? (
            <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5 }}>
              {description}
            </Typography>
          ) : null}
        </Box>
      ) : null}

      {toolbar != null ? (
        <Box
          sx={{
            px: { xs: 2, sm: 2.5 },
            py: 1.5,
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          {toolbar}
        </Box>
      ) : null}

      <Box
        sx={
          bodyPadding
            ? {
                p: {
                  xs: "calc(var(--lh-density, 1) * 16px)",
                  sm: "calc(var(--lh-density, 1) * 20px)",
                },
              }
            : undefined
        }
      >
        {children}
      </Box>
    </Box>
  );
}
