"use client";

import { Box, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import ModernButton from "@/components/ModernButton";
import { tokens } from "@/styles/color";

// ─── SectionNav — top sub-nav for an app area with sibling pages ─────────────
// Generalizes the former AdminNav. A transparent full-bleed bar (no second
// surface — see design_philosophy §7) with a bottom divider; its inner content
// aligns to the `wide` tier and reuses the standard page gutter. Active link is
// the contained indigo pill. Render it inside an area layout, above the page.

export interface SectionNavItem {
  href: string;
  label: string;
  /** Optional leading icon (e.g. a custom `@/components/icons` glyph). */
  icon?: ReactNode;
}

interface SectionNavProps {
  /** Mono kicker naming the area, e.g. "Quản trị". */
  scope: string;
  items: SectionNavItem[];
}

export default function SectionNav({ scope, items }: SectionNavProps) {
  const pathname = usePathname();

  // Longest-prefix wins, so an index item (e.g. "/account") doesn't stay active
  // on its own children ("/account/subscription") — the deeper item takes over.
  const activeHref = items.reduce((best, it) => {
    const matches = pathname === it.href || pathname.startsWith(`${it.href}/`);
    return matches && it.href.length > best.length ? it.href : best;
  }, "");

  return (
    <Box sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
      <Box sx={{ maxWidth: tokens.layout.wide, mx: "auto", px: { xs: 2, md: 3 }, py: 1 }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Typography
            component="span"
            sx={{
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.1em",
              textTransform: "uppercase",
              color: "text.secondary",
              mr: 1,
            }}
          >
            {scope}
          </Typography>
          {items.map((it) => {
            const active = it.href === activeHref;
            return (
              <ModernButton
                key={it.href}
                component={Link}
                href={it.href}
                size="small"
                buttonVariant={active ? "primary" : "ghost"}
                startIcon={it.icon}
                sx={active ? undefined : { color: "text.secondary" }}
              >
                {it.label}
              </ModernButton>
            );
          })}
        </Stack>
      </Box>
    </Box>
  );
}
