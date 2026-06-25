"use client";

import { CottageOutlined } from "@mui/icons-material";
import { Box, Tooltip, useTheme } from "@mui/material";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HOME, SITE_NAME } from "@/configs/constants";
import HeaderWeatherWidget from "./components/HeaderWeatherWidget";
import UtilityControls from "./components/UtilityControls";
import { HEADER_HEIGHT, isHeaderHidden } from "./visibility";

/**
 * Site header — a fully transparent overlay that floats over the page content.
 *
 * It carries no background/border of its own (no second surface, no seam): the
 * page background reads continuously edge-to-edge. The app shell reserves a
 * top padding equal to HEADER_HEIGHT so content starts below the bar; content
 * scrolls underneath it.
 *
 * Layout: logo + weather/clock on the left; language · theme · notifications ·
 * account on the right via UtilityControls.
 *
 * Hidden on the landing ("/") and inside the course player ("/courses/<slug>"),
 * which carry their own chrome.
 */
const Header = () => {
  const pathname = usePathname();
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const brand = theme.palette.primary.main;
  const border = isDark ? "#30363D" : "#DDE4F5";

  if (isHeaderHidden(pathname)) return null;

  return (
    <Box
      component="header"
      sx={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: HEADER_HEIGHT,
        zIndex: 1100,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        px: { xs: 2, sm: 3 },
        // Transparent overlay: only the interactive clusters capture pointer
        // events, so clicks pass through the empty middle to the content below.
        pointerEvents: "none",
      }}
    >
      {/* ── Left — logo + weather/clock ── */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: { xs: 0.5, sm: 1 },
          pointerEvents: "auto",
        }}
      >
        <Tooltip title={SITE_NAME} placement="bottom">
          <Link
            href={HOME}
            aria-label={SITE_NAME}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              textDecoration: "none",
            }}
          >
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 35,
                height: 35,
                borderRadius: "10px",
                color: brand,
                border: `1px solid ${border}`,
                transition: "all 0.2s ease",
                "&:hover": {
                  borderColor: brand,
                  color: isDark ? theme.palette.primary.light : theme.palette.primary.dark,
                },
              }}
            >
              <CottageOutlined sx={{ fontSize: 22 }} aria-hidden />
            </Box>
          </Link>
        </Tooltip>
        {/* Smallest screens get the compact clock-only chip (the full weather chip
            would crowd the utility cluster on the right); sm+ shows it in full. */}
        <Box sx={{ display: { xs: "flex", sm: "none" }, alignItems: "center" }}>
          <HeaderWeatherWidget clockOnly />
        </Box>
        <Box sx={{ display: { xs: "none", sm: "flex" }, alignItems: "center" }}>
          <HeaderWeatherWidget />
        </Box>
      </Box>

      {/* ── Right — language · theme · notifications · account ── */}
      <UtilityControls weather={false} sx={{ pointerEvents: "auto" }} />
    </Box>
  );
};

export default Header;
