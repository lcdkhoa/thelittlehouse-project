// ─── Landing — the signed-out root page ──────────────────────────────────────
// The mascot is a looping video clip and is the hero; the clock is a small
// detail beside a time-of-day greeting. The visitor's real weather (useWeather)
// only selects which clip plays — there is no on-screen weather. The only
// controls are sign-in and language; the theme toggle mirrors the rest of the
// site.
"use client";

import { ArrowForward } from "@mui/icons-material";
import { Box, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import ActionButton from "@/components/Buttons/ActionButton";
import UtilityControls from "@/components/Header/components/UtilityControls";
import { AUTH } from "@/configs/constants";
import { useLocale } from "@/contexts/LocaleContext";
import { useTheme as useColorMode } from "@/contexts/ThemeContext";
import MarketingSections, {
  type LandingFeaturedCourse,
  type LandingPlan,
} from "./MarketingSections";
import MascotVideo from "./MascotVideo";
import WeatherScene from "./WeatherScene";
import { DEFAULT_CLIP, greetingFor, LANDING_COPY } from "./content";

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export default function Landing({
  featured = [],
  plans = [],
}: {
  featured?: LandingFeaturedCourse[];
  plans?: LandingPlan[];
}) {
  const muiTheme = useTheme();
  // Resolved color scheme from the app ThemeContext (theme.palette.mode is
  // frozen to "light" under the CSS-variables theme).
  const { theme: colorMode } = useColorMode();
  const dark = colorMode === "dark";
  const { locale } = useLocale();

  // Live clock — null until mounted to avoid an SSR hydration mismatch.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const copy = LANDING_COPY[locale];
  const hour = now ? now.getHours() : 12;
  const isDay = hour >= 5 && hour < 18;

  const clip = DEFAULT_CLIP;

  const greeting = now ? greetingFor(hour, locale) : copy.welcome;
  const time = now ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : "";

  return (
    <Box sx={{ position: "relative", color: "text.primary", bgcolor: "background.default" }}>
      {/* ── Hero viewport: mascot + greeting (the original full-screen landing).
          The page now scrolls — marketing sections follow below. ── */}
      <Box
        sx={{
          position: "relative",
          height: "100dvh",
          minHeight: 560,
          overflow: "hidden",
        }}
      >
        {/* Time-reactive background (behind the hero) */}
        <WeatherScene isDay={isDay} dark={dark} />

        {/* Foreground */}
        <Box
          sx={{
            position: "relative",
            zIndex: 3,
            height: "100%",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* ── Top bar ── */}
          <Box
            component="header"
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              px: { xs: 2.5, sm: 5 },
              py: 2.5,
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
              <Image
                src="/icon.ico"
                alt="Ngoi Nha Nho"
                width={60}
                height={60}
                style={{ objectFit: "contain" }}
              />
              <Typography
                sx={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 800,
                  fontSize: "1.1rem",
                  letterSpacing: "-0.02em",
                }}
              >
                Ngôi Nhà Nhỏ
              </Typography>
            </Box>

            {/* Shared utility cluster — landing only needs language + theme (it is
              signed-out and weather drives the mascot clip, not an on-screen chip). */}
            <UtilityControls
              weather={false}
              notifications={false}
              account={false}
              frosted
              sx={{ gap: 1.25 }}
            />
          </Box>

          {/* ── Hero — copy left, character in a tinted side panel ── */}
          <Box
            component="main"
            sx={{
              flex: 1,
              minHeight: 0,
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              px: { xs: 3, md: 6 },
              py: { xs: 2, md: 3 },
            }}
          >
            <Box
              sx={{
                width: "100%",
                maxWidth: 1180,
                height: "100%",
                display: "flex",
                flexDirection: { xs: "column-reverse", md: "row" },
                alignItems: "center",
                justifyContent: "center",
                gap: { xs: 3, md: 8 },
              }}
            >
              {/* Copy */}
              <Box
                sx={{
                  flex: 1,
                  minWidth: 0,
                  maxWidth: 520,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: { xs: "center", md: "flex-start" },
                  textAlign: { xs: "center", md: "left" },
                }}
              >
                <Typography
                  component="h1"
                  sx={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 800,
                    fontSize: "clamp(2.25rem, 4.5vw, 3.25rem)",
                    letterSpacing: "-0.02em",
                    lineHeight: 1.05,
                    display: "inline-flex",
                    alignItems: "baseline",
                    gap: "0.5ch",
                    flexWrap: "wrap",
                    justifyContent: { xs: "center", md: "flex-start" },
                  }}
                >
                  <span>{greeting}</span>
                  {time ? (
                    <Box
                      component="span"
                      sx={{
                        fontFamily: "var(--font-mono)",
                        fontWeight: 600,
                        fontSize: "0.42em",
                        color: "text.secondary",
                        fontVariantNumeric: "tabular-nums",
                        transform: "translateY(-0.12em)",
                      }}
                    >
                      {time}
                    </Box>
                  ) : null}
                </Typography>

                {/* accent rule */}
                <Box
                  sx={{ width: 64, height: 4, borderRadius: 2, bgcolor: "primary.main", mt: 2.5 }}
                />

                <Typography
                  sx={{ mt: 2, color: "text.secondary", maxWidth: "34ch" }}
                  variant="subtitle1"
                >
                  {copy.subline}
                </Typography>

                <ActionButton
                  component={Link}
                  href={AUTH.routes.signIn}
                  size="large"
                  endIcon={<ArrowForward />}
                  sx={{
                    mt: 3.5,
                    px: 4,
                    py: 1.4,
                    fontSize: "1rem",
                    "& .MuiButton-endIcon": { transition: "transform .2s" },
                    "&:hover .MuiButton-endIcon": { transform: "translateX(3px)" },
                  }}
                >
                  {copy.cta}
                </ActionButton>
              </Box>

              {/* Character (no backdrop frame) */}
              <Box
                sx={{
                  position: "relative",
                  flexShrink: 0,
                  display: "flex",
                  alignItems: "flex-end",
                  justifyContent: "center",
                  width: { xs: "min(80vw, 340px)", md: "clamp(320px, 34vw, 480px)" },
                  height: { xs: "min(46vh, 360px)", md: "min(76vh, 620px)" },
                }}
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
                    background: `radial-gradient(circle, rgba(${(muiTheme.vars || muiTheme).palette.primary.mainChannel} / ${dark ? 0.3 : 0.22}) 0%, transparent 62%)`,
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
                    background: `radial-gradient(ellipse, ${alpha(
                      "#000000",
                      dark ? 0.5 : 0.22,
                    )} 0%, transparent 70%)`,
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
                  <MascotVideo src={clip} label="Ngoi Nha Nho mascot" />
                </Box>
              </Box>
            </Box>
          </Box>
        </Box>
      </Box>

      {/* ── Marketing sections (features · featured courses · pricing · CTA) ── */}
      <MarketingSections featured={featured} plans={plans} />
    </Box>
  );
}
