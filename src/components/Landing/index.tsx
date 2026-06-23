// ─── Landing — the signed-out root page ──────────────────────────────────────
// The mascot is a looping video clip and is the hero; the clock is a small
// detail beside a time-of-day greeting. The visitor's real weather (useWeather)
// only selects which clip plays — there is no on-screen weather. The only
// controls are sign-in and language; the theme toggle mirrors the rest of the
// site.
"use client";

import { ArrowForward, DarkMode, LightMode } from "@mui/icons-material";
import { Box, IconButton, Tooltip, Typography } from "@mui/material";
import { alpha, useTheme } from "@mui/material/styles";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import ActionButton from "@/components/Buttons/ActionButton";
import { AUTH } from "@/configs/constants";
import { useLocale } from "@/contexts/LocaleContext";
import { useTheme as useColorMode } from "@/contexts/ThemeContext";
import { useWeather } from "@/hooks/useWeather";
import { tokens } from "@/styles/color";
import MascotVideo from "./MascotVideo";
import { clipFor, greetingFor, LANDING_COPY } from "./content";

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

export default function Landing() {
  const muiTheme = useTheme();
  const dark = muiTheme.palette.mode === "dark";
  const { toggleTheme } = useColorMode();
  const { locale, setLocale } = useLocale();
  const { weather } = useWeather();

  // Live clock — null until mounted to avoid an SSR hydration mismatch.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const copy = LANDING_COPY[locale];
  const hour = now ? now.getHours() : 12;

  // Weather only selects the clip; the default plays until it resolves.
  const clip = clipFor(weather?.condition);

  const greeting = now ? greetingFor(hour, locale) : copy.welcome;
  const time = now ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : "";

  return (
    <Box
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: 1,
        overflow: "hidden",
        color: "text.primary",
        background: `radial-gradient(120% 80% at 50% 0%, ${alpha(
          muiTheme.palette.primary.main,
          dark ? 0.16 : 0.12,
        )} 0%, ${muiTheme.palette.background.default} 60%)`,
      }}
    >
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
              alt="the Little House"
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
              the Little House
            </Typography>
          </Box>

          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            {/* Language */}
            <Box
              role="group"
              aria-label="Language"
              sx={{
                display: "inline-flex",
                p: "3px",
                gap: "2px",
                borderRadius: 9999,
                border: "1px solid",
                borderColor: "divider",
                bgcolor: alpha(muiTheme.palette.background.paper, 0.55),
                backdropFilter: "blur(14px)",
              }}
            >
              {(["en", "vi"] as const).map((l) => {
                const active = locale === l;
                return (
                  <Box
                    key={l}
                    component="button"
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLocale(l)}
                    sx={{
                      fontFamily: "var(--font-mono)",
                      fontSize: "0.72rem",
                      fontWeight: 600,
                      letterSpacing: "0.04em",
                      cursor: "pointer",
                      border: 0,
                      px: 1.4,
                      py: 0.6,
                      borderRadius: 9999,
                      color: active ? (dark ? "background.default" : "#fff") : "text.secondary",
                      bgcolor: active ? "primary.main" : "transparent",
                      transition: "color .2s, background .2s",
                    }}
                  >
                    {l.toUpperCase()}
                  </Box>
                );
              })}
            </Box>

            {/* Theme */}
            <Tooltip title={dark ? "Switch to light mode" : "Switch to dark mode"}>
              <IconButton
                onClick={toggleTheme}
                aria-label="Toggle theme"
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: "10px",
                  border: "1px solid",
                  borderColor: "divider",
                  color: "text.secondary",
                  bgcolor: alpha(muiTheme.palette.background.paper, 0.55),
                  backdropFilter: "blur(14px)",
                  "&:hover": { color: "text.primary", borderColor: "primary.main" },
                }}
              >
                {dark ? <LightMode sx={{ fontSize: 17 }} /> : <DarkMode sx={{ fontSize: 17 }} />}
              </IconButton>
            </Tooltip>
          </Box>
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

            {/* Tinted panel + character */}
            <Box
              sx={{
                position: "relative",
                flexShrink: 0,
                overflow: "hidden",
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
                width: { xs: "min(80vw, 340px)", md: "clamp(320px, 34vw, 480px)" },
                height: { xs: "min(46vh, 360px)", md: "min(76vh, 620px)" },
                borderRadius: { xs: "28px", md: "32px" },
                border: "1px solid",
                borderColor: dark ? alpha("#FFFFFF", 0.06) : alpha(tokens.indigo[300], 0.5),
                background: dark
                  ? `linear-gradient(165deg, ${tokens.indigo[800]} 0%, ${muiTheme.palette.background.paper} 100%)`
                  : `linear-gradient(165deg, ${tokens.indigo[200]} 0%, ${tokens.indigo[50]} 58%, #FFFFFF 100%)`,
                boxShadow: dark
                  ? `0 30px 80px ${alpha("#000000", 0.5)}`
                  : `0 30px 80px ${alpha(tokens.indigo[600], 0.18)}`,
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
                  background: `radial-gradient(circle, ${alpha(
                    muiTheme.palette.primary.main,
                    dark ? 0.3 : 0.22,
                  )} 0%, transparent 62%)`,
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
                <MascotVideo src={clip} />
              </Box>
            </Box>
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
