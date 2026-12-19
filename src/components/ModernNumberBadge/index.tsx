import { Box, type SxProps, type Theme } from "@mui/material";

/**
 * ModernNumberBadge — the small pine number badge for numbered editorial cards
 * (Playful-Editorial, born in the D-167 quiz recompose, extracted to shared in
 * D-169). Display-font digit on a pine pill; decorative (`aria-hidden`) since the
 * count is conveyed by the adjacent label. `size` scales the pill (default 26px).
 */
export default function ModernNumberBadge({
  n,
  size = 26,
  sx,
}: {
  n: number;
  size?: number;
  sx?: SxProps<Theme>;
}) {
  return (
    <Box
      aria-hidden
      sx={[
        {
          width: size,
          height: size,
          flexShrink: 0,
          borderRadius: "var(--lh-radius-pill)",
          bgcolor: "primary.main",
          color: "primary.contrastText",
          display: "grid",
          placeItems: "center",
          fontFamily: "var(--font-display)",
          fontWeight: 700,
          fontSize: size * 0.5,
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    >
      {n}
    </Box>
  );
}
