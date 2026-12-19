import { Box, Stack, Typography, type SxProps, type Theme } from "@mui/material";
import type { ReactNode } from "react";

/**
 * ModernGroupCard — a labelled config/content group (Playful-Editorial, born in the
 * D-167 chart editor, extracted to shared in D-169): a bordered card with an
 * uppercase pine eyebrow so each section reads apart at a glance. Optional `hint`
 * sits beside the label; `sx` merges onto the card for consumer tweaks.
 */
export default function ModernGroupCard({
  label,
  hint,
  children,
  sx,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  sx?: SxProps<Theme>;
}) {
  return (
    <Box
      sx={[
        {
          backgroundColor: "var(--lh-card-bg, var(--lh-surface-card))",
          border:
            "var(--lh-card-border-w, 1px) solid var(--lh-card-border-c, var(--lh-border-subtle))",
          boxShadow: "var(--lh-card-shadow, none)",
          borderRadius: "var(--lh-radius-sm)",
          p: 1.75,
          display: "flex",
          flexDirection: "column",
          gap: 1.25,
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
        <Typography
          component="span"
          sx={{
            fontSize: 10.5,
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            color: "primary.main",
          }}
        >
          {label}
        </Typography>
        {hint}
      </Stack>
      {children}
    </Box>
  );
}
