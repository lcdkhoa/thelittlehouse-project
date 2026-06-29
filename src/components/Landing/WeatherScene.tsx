// ─── WeatherScene — the weather-reactive background layer ─────────────────────
// A full-bleed layer behind the mascot. It blends a weather-tinted gradient over
// the theme background, and layers soft CSS decoration (celestial glow).
"use client";

import { Box } from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { sceneFor, type WeatherScene as Scene } from "./weather-visuals";

export default function WeatherScene({
  isDay,
  dark,
}: {
  isDay: boolean;
  dark: boolean;
}) {
  const [mounted, setMounted] = useState(false);

  const scene: Scene = useMemo(() => sceneFor(isDay, dark), [isDay, dark]);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  return (
    <Box aria-hidden sx={{ position: "absolute", inset: 0, zIndex: 0, overflow: "hidden" }}>
      {/* Weather-tinted gradient over the theme background */}
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          transition: "background 1.2s ease",
          background: `radial-gradient(130% 90% at 50% -10%, ${scene.tintA} 0%, transparent 55%),
            linear-gradient(180deg, ${scene.tintB} 0%, transparent 70%)`,
        }}
      />

      {/* Celestial glow (sun / moon) */}
      {scene.glow ? (
        <Box
          sx={{
            position: "absolute",
            top: "8%",
            right: "14%",
            width: "min(34vw, 360px)",
            aspectRatio: "1 / 1",
            borderRadius: "50%",
            filter: "blur(8px)",
            background: `radial-gradient(circle, ${scene.glow} 0%, transparent 65%)`,
          }}
        />
      ) : null}
    </Box>
  );
}
