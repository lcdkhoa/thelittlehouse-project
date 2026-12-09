import { Box, type SxProps, type Theme } from "@mui/material";
import { tokens } from "@/styles/color";

// ─── ModernPageContainer — the one tiered content column ─────────────────────
// Every app screen (admin / teach / account / detail pages) wraps its content in
// this instead of hand-rolling a max-width. Three tiers only, read straight from
// `tokens.layout` — see docs/design_philosophy.md §7:
//   reading 720  · single-column read/entry (forms, settings, auth, lesson body)
//   content 1080 · standard lists & detail (dashboards, editors, detail panels)
//   wide    1280 · dense tables & browse grids (admin tables, course browse)
// Gutter + vertical rhythm are fixed: px {16,24}, py 40 (tokens.space.10).

const TIER_MAX_WIDTH = {
  reading: tokens.layout.reading,
  content: tokens.layout.content,
  wide: tokens.layout.wide,
} as const;

export type PageTier = keyof typeof TIER_MAX_WIDTH;

interface ModernPageContainerProps {
  tier?: PageTier;
  children: React.ReactNode;
  /** Rendered element — defaults to <main> for the primary content region. */
  component?: React.ElementType;
  sx?: SxProps<Theme>;
}

export default function ModernPageContainer({
  tier = "content",
  children,
  component = "main",
  sx,
}: ModernPageContainerProps) {
  return (
    <Box
      component={component}
      sx={{
        width: "100%",
        maxWidth: TIER_MAX_WIDTH[tier],
        mx: "auto",
        px: { xs: 2, md: 3 }, // 16 → 24 (tokens.space.4 → .6)
        py: 5, // 40 (tokens.space.10)
        ...sx,
      }}
    >
      {children}
    </Box>
  );
}
