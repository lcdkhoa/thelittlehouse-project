/**
 * HeaderThemeToggle — compact light/dark switch for the header control cluster.
 * Extracted from the header so the landing, course player, and any other surface
 * can compose the exact same control instead of re-implementing it.
 */
"use client";

import { DarkMode, LightMode } from "@mui/icons-material";
import { IconButton, Tooltip } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useTheme } from "@/contexts/ThemeContext";

export default function HeaderThemeToggle() {
  const { theme: colorMode, toggleTheme } = useTheme();
  const { t } = useTranslation();
  const isDark = colorMode === "dark";

  return (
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
  );
}
