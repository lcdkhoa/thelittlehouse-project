"use client";

import { Box, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { tokens } from "@/styles/color";

// ─── ModernSectionNav — top sub-nav for an app area with sibling pages ─────────────
// Generalizes the former AdminNav. A full-bleed bar sitting directly under the
// global header, joined to the page by a bottom divider; its inner content
// aligns to the `wide` tier and reuses the standard page gutter. Tabs are
// underline-style (D-189 rev): the active item is pine text with a 2px pine
// underline resting on the bar's bottom divider — a classic sub-nav, not a row
// of floating pills. NOT sticky: a sticky bar with a solid ground scrolls over
// and hides the page title beneath it. Render inside an area layout, above the
// page. (`/help` is the one area with its own left-rail shell — D-185.)

export interface SectionNavItem {
  href: string;
  label: string;
  /** Compact label shown below the `sm` breakpoint; the full `label` stays the accessible name. */
  shortLabel?: string;
  /** Optional leading icon (e.g. a custom `@/components/icons` glyph). */
  icon?: ReactNode;
}

interface SectionNavProps {
  /** Mono kicker naming the area, e.g. "Quản trị". */
  scope: string;
  items: SectionNavItem[];
}

export default function ModernSectionNav({ scope, items }: SectionNavProps) {
  const pathname = usePathname();

  // Longest-prefix wins, so an index item (e.g. "/account") doesn't stay active
  // on its own children ("/account/subscription") — the deeper item takes over.
  const activeHref = items.reduce((best, it) => {
    const matches = pathname === it.href || pathname.startsWith(`${it.href}/`);
    return matches && it.href.length > best.length ? it.href : best;
  }, "");

  return (
    <Box sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
      <Box sx={{ maxWidth: tokens.layout.wide, mx: "auto", px: { xs: 2, md: 3 } }}>
        <Stack
          direction="row"
          sx={{ alignItems: "center", columnGap: 0.5, rowGap: 0, flexWrap: "wrap" }}
        >
          <Typography
            component="span"
            sx={{
              fontFamily: "var(--font-mono)",
              fontSize: "var(--lh-text-2xs)",
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "text.secondary",
              mr: 1.5,
              py: 1.5,
            }}
          >
            {scope}
          </Typography>
          {items.map((it) => {
            const active = it.href === activeHref;
            return (
              <Box
                key={it.href}
                component={Link}
                href={it.href}
                aria-label={it.shortLabel ? it.label : undefined}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.75,
                  py: 1.5,
                  px: 1,
                  // Underline rests on the bar's bottom divider.
                  mb: "-1px",
                  borderBottom: "2px solid",
                  borderColor: active ? "primary.main" : "transparent",
                  color: active ? "primary.main" : "text.secondary",
                  fontSize: "var(--lh-text-md)",
                  fontWeight: active ? 700 : 500,
                  lineHeight: 1.2,
                  textDecoration: "none",
                  whiteSpace: "nowrap",
                  transition: (theme) =>
                    theme.transitions.create(["color", "border-color"], {
                      duration: theme.transitions.duration.shorter,
                    }),
                  "& svg": { flexShrink: 0 },
                  "&:hover": { color: active ? "primary.main" : "text.primary" },
                  "&:focus-visible": {
                    outline: "2px solid",
                    outlineColor: "primary.main",
                    outlineOffset: "-2px",
                    borderRadius: "var(--lh-radius-xs)",
                  },
                }}
              >
                {it.icon}
                {it.shortLabel ? (
                  <>
                    <Box component="span" sx={{ display: { xs: "inline", sm: "none" } }}>
                      {it.shortLabel}
                    </Box>
                    <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
                      {it.label}
                    </Box>
                  </>
                ) : (
                  it.label
                )}
              </Box>
            );
          })}
        </Stack>
      </Box>
    </Box>
  );
}
