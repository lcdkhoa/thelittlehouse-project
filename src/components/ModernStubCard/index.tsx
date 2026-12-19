"use client";

import Box from "@mui/material/Box";
import type { Theme } from "@mui/material/styles";
import type { ReactNode } from "react";

export type StubTone = "foil" | "plain" | "stamp";

export interface ModernStubCardProps {
  /** Card body content. */
  children: ReactNode;
  /** Tear-off stub content. */
  stub: ReactNode;
  /** Visual treatment of the stub. */
  tone: StubTone;
  /** Foil palette; used when tone="foil". Defaults to "primary". */
  plan?: "premium" | "ultra";
  /** Stub column width in px at sm and up. Defaults to 280. */
  stubWidth?: number;
  /** Stamp color; used when tone="stamp". Defaults to "success". */
  stampColor?: "success" | "warning" | "error";
  "aria-label"?: string;
}

type FoilPaletteKey = "primary" | "warning";

interface FoilPaletteColor {
  light: string;
  main: string;
  contrastText: string;
}

interface VarsAwareTheme {
  vars?: { palette: Record<FoilPaletteKey, FoilPaletteColor> };
  palette: Record<FoilPaletteKey, FoilPaletteColor>;
}

/** The app is configured with CSS variables, so `theme.vars` exists. */
function resolvePalette(theme: Theme): VarsAwareTheme["palette"] {
  const varsAware = theme as unknown as VarsAwareTheme;
  return varsAware.vars?.palette ?? varsAware.palette;
}

export default function ModernStubCard({
  children,
  stub,
  tone,
  plan,
  stubWidth = 280,
  stampColor = "success",
  "aria-label": ariaLabel,
}: ModernStubCardProps) {
  const foilKey: FoilPaletteKey = plan === "ultra" ? "warning" : "primary";

  const stubBody =
    tone === "stamp" ? (
      <Box
        sx={{
          border: "3px solid",
          borderColor: `${stampColor}.main`,
          borderRadius: "50%",
          p: 2,
          textAlign: "center",
          color: `${stampColor}.dark`,
          mx: "auto",
        }}
      >
        {stub}
      </Box>
    ) : (
      stub
    );

  return (
    <Box
      component="section"
      aria-label={ariaLabel}
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "minmax(0, 1fr)",
          sm: `minmax(0, 1fr) ${stubWidth}px`,
        },
        borderRadius: "var(--lh-radius-lg)",
        overflow: "hidden",
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        boxShadow: (theme: Theme) => theme.shadows[4],
      }}
    >
      <Box sx={{ p: { xs: 2.5, sm: 3 }, minWidth: 0 }}>{children}</Box>
      <Box
        data-tone={tone}
        data-testid="stub-card-stub"
        sx={[
          {
            p: 2.5,
            position: "relative",
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
            order: { xs: -1, sm: 0 },
            borderLeft: { xs: 0, sm: "2px dashed" },
            borderBottom: { xs: "2px dashed", sm: 0 },
            borderColor: "divider",
          },
          (theme: Theme) => {
            if (tone === "foil") {
              const foilPalette = resolvePalette(theme)[foilKey];
              return {
                backgroundImage: `linear-gradient(160deg, ${foilPalette.light}, ${foilPalette.main})`,
                color: foilPalette.contrastText,
              };
            }
            if (tone === "plain") {
              return { bgcolor: "background.default" };
            }
            return {
              bgcolor: "background.paper",
              alignItems: "center",
              justifyContent: "center",
            };
          },
        ]}
      >
        {stubBody}
      </Box>
    </Box>
  );
}
