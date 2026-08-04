// ─── AuthBrandPanel — the branded left half of the auth split layout ─────────
// Deep brand wash + the page's mascot + a tagline. Purely decorative: every
// interactive control (logo link, language toggle, the form itself) lives in
// the right half, so hiding this panel below `md` costs the user nothing.
"use client";

import { Box, Typography } from "@mui/material";
import { useBrand } from "@/brands/BrandContext";
import MascotVideo from "@/components/Landing/MascotVideo";
import { useTranslation } from "@/contexts/LocaleContext";
import { AUTH_PANELS, DEFAULT_AUTH_PANEL, type AuthPanelKey } from "./authPanels";

/** Diameter of the frosted stage the mascot floats inside. */
const STAGE = 280;

export default function AuthBrandPanel({ panel = DEFAULT_AUTH_PANEL }: { panel?: AuthPanelKey }) {
  const { t } = useTranslation();
  const brand = useBrand();
  const content = AUTH_PANELS[panel] ?? AUTH_PANELS[DEFAULT_AUTH_PANEL];
  const tagline = t(content.taglineKey);

  return (
    <Box
      aria-hidden
      sx={{
        // Decorative half: dropped entirely on small screens (the design's
        // 900px breakpoint == MUI `md`).
        display: { xs: "none", md: "flex" },
        flex: "0 0 44%",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        overflow: "hidden",
        px: 6,
        py: 8,
        background: "var(--lh-auth-gradient)",
        // Two oversized soft discs, bled off opposite corners (design §left panel).
        "&::before, &::after": {
          content: '""',
          position: "absolute",
          borderRadius: "50%",
          backgroundColor: "rgba(255,255,255,0.04)",
        },
        "&::before": { top: -120, right: -120, width: 400, height: 400 },
        "&::after": { bottom: -80, left: -60, width: 300, height: 300 },
      }}
    >
      <Box sx={{ position: "relative", zIndex: 1, textAlign: "center", maxWidth: 380 }}>
        <Box
          sx={{
            width: STAGE,
            height: STAGE,
            mx: "auto",
            mb: 3.5,
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: "50%",
            // Opaque off-white, NOT a translucent tint: the mascot clip is a cut
            // with white left around the edges, so the stage has to be the same
            // family of light grey for that fringe to disappear into it. A
            // see-through disc over the green gradient makes the cut obvious.
            backgroundColor: "background.body",
            border: "1px solid rgba(255,255,255,0.35)",
            boxShadow: "0 12px 40px rgba(0,0,0,0.18)",
            // The clip is square; clip it to the disc so no corner pokes out.
            overflow: "hidden",
          }}
        >
          {/* Sized wrapper so the clip (or its absence) never shifts layout. No
              drop-shadow here: it would trace the clip's square edge across the
              light disc, which is the very seam this stage exists to hide. */}
          <Box sx={{ width: "100%", height: "100%" }}>
            <MascotVideo src={content.clip} label={brand.siteName} />
          </Box>
        </Box>

        <Typography
          variant="h4"
          component="p"
          sx={{ color: "common.white", fontWeight: 700, lineHeight: 1.25, mb: 2 }}
        >
          {tagline}
        </Typography>
        <Typography
          variant="body2"
          sx={{ color: "rgba(255,255,255,0.75)", fontWeight: 300, lineHeight: 1.65 }}
        >
          {t(content.descriptionKey, { site: brand.siteName })}
        </Typography>
      </Box>

      {/* Decorative pill + dots (design §deco-dots). */}
      <Box sx={{ position: "absolute", bottom: 48, display: "flex", gap: 1, zIndex: 1 }}>
        {[0, 1, 2].map((i) => (
          <Box
            key={i}
            sx={{
              height: 8,
              width: i === 0 ? 24 : 8,
              borderRadius: i === 0 ? "4px" : "50%",
              backgroundColor: i === 0 ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.25)",
            }}
          />
        ))}
      </Box>
    </Box>
  );
}
