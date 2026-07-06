"use client";

import { Suspense, useEffect, useState } from "react";
import { Box, Tooltip } from "@mui/material";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBrand } from "@/brands/BrandContext";
import { HOME } from "@/configs/constants";
import HeaderWeatherWidget from "./components/HeadeClockWidget";
import HeaderMyLearningLink from "./components/HeaderMyLearningLink";
import UtilityControls from "./components/UtilityControls";
import { HEADER_HEIGHT, isHeaderHidden } from "./visibility";
import HeaderSearchBar from "./components/HeaderSearchBar";
import Image from "next/image";
import { useTranslation } from "@/contexts/LocaleContext";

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
  const isLoginPage = pathname === "/login" || pathname === "/signup";
  const { t } = useTranslation();
  const brand = useBrand();

  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target && target.scrollTop !== undefined) {
        setIsScrolled(target.scrollTop > 10);
      } else {
        setIsScrolled(window.scrollY > 10);
      }
    };

    window.addEventListener("scroll", handleScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll, { capture: true });
    };
  }, []);

  if (isHeaderHidden(pathname)) return null;

  return (
    <Box
      component="header"
      sx={(theme) => ({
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

        // Dynamic background styling when scrolled (glassy chrome per scheme).
        transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
        backgroundColor: isScrolled ? "background.header" : "transparent",
        backdropFilter: isScrolled ? "blur(12px)" : "none",
        borderBottom: "1px solid",
        borderColor: isScrolled ? "divider" : "transparent",
        boxShadow: isScrolled ? "0 4px 20px rgba(var(--lh-shadow-rgb),0.08)" : "none",
        ...theme.applyStyles("dark", {
          boxShadow: isScrolled ? "0 4px 20px rgba(0,0,0,0.4)" : "none",
        }),
      })}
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
        <Tooltip title={t("common.home")} placement="bottom">
          <Link
            href={HOME}
            aria-label={brand.siteName}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              textDecoration: "none",
            }}
          >
            <Box
              sx={(theme) => ({
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 35,
                height: 35,
                borderRadius: "10px",
                color: "primary.main",
                border: "1px solid",
                borderColor: "divider",
                transition: "all 0.2s ease",
                "&:hover": {
                  borderColor: "primary.main",
                  color: "primary.dark",
                },
                ...theme.applyStyles("dark", {
                  "&:hover": {
                    borderColor: "primary.main",
                    color: "primary.light",
                  },
                }),
              })}
            >
              <Image
                src={brand.assets.logo ?? brand.assets.favicon}
                alt={brand.siteName}
                width={35}
                height={35}
                style={{ objectFit: "contain" }}
              />
            </Box>
          </Link>
        </Tooltip>
        <Box sx={{ display: "flex", alignItems: "center" }}>
          <HeaderWeatherWidget />
        </Box>
        {!isLoginPage && <HeaderMyLearningLink />}
      </Box>

      {/* ── Middle — search bar ── */}
      {!isLoginPage && (
        <Box sx={{ pointerEvents: "auto" }}>
          <Suspense fallback={null}>
            <HeaderSearchBar />
          </Suspense>
        </Box>
      )}

      {/* ── Right — language · theme · notifications · account ── */}
      <UtilityControls weather={false} account={!isLoginPage} sx={{ pointerEvents: "auto" }} />
    </Box>
  );
};

export default Header;
