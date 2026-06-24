"use client";

import { Box } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HOME } from "@/configs/constants";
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
        <Link
          href={HOME}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
        >
          <Image
            src="/icon.ico"
            alt="Logo"
            width={38}
            height={38}
            style={{ objectFit: "contain" }}
          />
        </Link>
        <HeaderWeatherWidget />
      </Box>

      {/* ── Right — language · theme · notifications · account ── */}
      <UtilityControls weather={false} sx={{ pointerEvents: "auto" }} />
    </Box>
  );
};

export default Header;
