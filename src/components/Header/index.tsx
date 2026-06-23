"use client";

import { DarkMode, LightMode } from "@mui/icons-material";
import { Box, IconButton, Toolbar, Tooltip } from "@mui/material";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { HOME } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { useTheme } from "@/contexts/ThemeContext";

import HeaderAuth from "./components/HeaderAuth";
import HeaderLanguageToggle from "./components/HeaderLanguageToggle";
import HeaderNotificationBell from "./components/HeaderNotificationBell";
import HeaderWeatherWidget from "./components/HeaderWeatherWidget";

/**
 * Site header — single-module layout.
 *
 * No navigation menu: the site renders the learning module directly, so the
 * header only carries the logo (links home → /learning), the weather/clock
 * widget, and the theme toggle.
 *
 * Hidden on the root route ("/"), which is the signed-out landing — it carries
 * its own self-contained top bar (logo + language + theme).
 */
const Header = () => {
  const { theme: colorMode, toggleTheme } = useTheme();
  const { t } = useTranslation();
  const isDark = colorMode === "dark";
  const pathname = usePathname();

  // Hidden on the landing ("/") and inside the course player ("/courses/<slug>"),
  // which carries its own top bar (clock/weather + progress + settings).
  if (pathname === "/" || pathname.startsWith("/courses/")) return null;

  return (
    <Toolbar
      sx={{
        gap: 3,
        position: "sticky",
        top: 0,
        left: 0,
        width: "100%",
        minHeight: 64,
        zIndex: 1100,
        display: "flex",
        justifyContent: "space-between",
        // ── Glass effect ──
        backgroundColor: isDark ? "rgba(13, 17, 23, 0.80)" : "rgba(250, 251, 255, 0.80)",
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        borderBottom: `1px solid ${isDark ? "rgba(48, 54, 61, 0.6)" : "rgba(221, 228, 245, 0.7)"}`,
        transition: "background-color 0.3s ease, border-color 0.3s ease",
      }}
    >
      {/* ── Left — weather/clock widget ── */}
      <Box
        sx={{
          flex: 1,
          display: "flex",
          justifyContent: "flex-start",
          alignItems: "center",
          gap: 1,
        }}
      >
        <HeaderWeatherWidget />
      </Box>

      {/* ── Center — Logo (links home) ── */}
      <Box
        sx={{
          position: "absolute",
          left: "50%",
          transform: "translateX(-50%)",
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
      </Box>

      {/* ── Right — theme toggle ── */}
      <Box
        sx={{
          flex: 1,
          display: "flex",
          justifyContent: "flex-end",
          alignItems: "center",
          gap: 1,
        }}
      >
        <HeaderLanguageToggle />
        <Tooltip title={isDark ? t("header.switchToLight") : t("header.switchToDark")}>
          <IconButton
            onClick={toggleTheme}
            size="small"
            sx={{
              width: 36,
              height: 36,
              borderRadius: "10px",
              color: isDark ? "#8B949E" : "#3D5A8A",
              backgroundColor: "transparent",
              border: `1px solid ${isDark ? "#30363D" : "#DDE4F5"}`,
              transition: "all 0.2s ease",
              "&:hover": {
                backgroundColor: isDark ? "#21262D" : "#E8EEFF",
                color: isDark ? "#E6EDF3" : "#1E88E5",
                borderColor: isDark ? "#388ED1" : "#1E88E5",
              },
            }}
          >
            {isDark ? <LightMode sx={{ fontSize: 16 }} /> : <DarkMode sx={{ fontSize: 16 }} />}
          </IconButton>
        </Tooltip>
        <HeaderNotificationBell />
        <HeaderAuth />
      </Box>
    </Toolbar>
  );
};

export default Header;
