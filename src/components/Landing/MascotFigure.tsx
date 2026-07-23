// ─── MascotFigure — the mascot character block (halo + shadow + clip) ─────────
// The full-figure mascot as it appears on the landing hero: a glow halo behind
// her, a soft ground shadow under her feet, and the looping clip on top
// (`objectFit: contain`, so she is never cropped). Extracted so the signed-out
// landing and the share-link Guest gate (D-237) render the exact same character
// over the same `WeatherScene` background instead of drifting apart.
"use client";

import { Box } from "@mui/material";
import { alpha, useTheme, type SxProps, type Theme } from "@mui/material/styles";
import MascotVideo from "./MascotVideo";
import { DEFAULT_CLIP } from "./content";

export default function MascotFigure({
  src = DEFAULT_CLIP,
  label = "Mascot",
  sx,
}: {
  /** Clip to play; defaults to the brand default loop. */
  src?: string;
  /** Accessible label for the clip. */
  label?: string;
  /** Sizing / positioning of the figure box (width + height). */
  sx?: SxProps<Theme>;
}) {
  const muiTheme = useTheme();

  return (
    <Box
      sx={[
        {
          position: "relative",
          flexShrink: 0,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {/* glow halo behind the character */}
      <Box
        sx={{
          position: "absolute",
          top: "10%",
          left: "50%",
          transform: "translateX(-50%)",
          width: "78%",
          aspectRatio: "1 / 1",
          borderRadius: "50%",
          background: `radial-gradient(circle, rgba(${(muiTheme.vars || muiTheme).palette.primary.mainChannel} / 0.22) 0%, transparent 62%)`,
        }}
      />
      {/* ground shadow under her feet */}
      <Box
        sx={{
          position: "absolute",
          bottom: "6%",
          left: "50%",
          transform: "translateX(-50%)",
          width: "60%",
          height: "8%",
          borderRadius: "50%",
          filter: "blur(5px)",
          background: `radial-gradient(ellipse, ${alpha("#000000", 0.22)} 0%, transparent 70%)`,
        }}
      />
      {/* character */}
      <Box
        sx={{
          position: "relative",
          zIndex: 1,
          width: "100%",
          height: "94%",
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "center",
        }}
      >
        <MascotVideo src={src} label={label} />
      </Box>
    </Box>
  );
}
