"use client";

import { Box, Chip, Typography, useMediaQuery, useTheme } from "@mui/material";
import ModernTabs from "@/components/ModernTabs";
import ModernTextField from "@/components/ModernTextField";
import type React from "react";

export interface FilterOption {
  label: string;
  value: string;
  count?: number;
}

export interface TabOption {
  label: string;
  count: number;
  /** Color for the count badge, defaults to primary */
  badgeColor?: "primary" | "error" | "success" | "warning";
}

interface SearchFilterBarProps {
  /** Controlled search input value */
  searchQuery: string;
  onSearchChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** Placeholder text for the search input */
  searchPlaceholder?: string;

  /** Tab options e.g. [{ label: "All Tools", count: 5 }, { label: "Favorites", count: 0 }] */
  tabs: TabOption[];
  activeTab: number;
  onTabChange: (value: number) => void;

  /** Category/tag filter chips — optional */
  filters?: FilterOption[];
  activeFilters?: string[];
  onFilterToggle?: (value: string) => void;
}

/**
 * SearchFilterBar — shared search + tab + optional category chip filter.
 * Used by both Tools and Blogs pages.
 */
export default function SearchFilterBar({
  searchQuery,
  onSearchChange,
  searchPlaceholder = "Search...",
  tabs,
  activeTab,
  onTabChange,
  filters,
  activeFilters = [],
  onFilterToggle,
}: SearchFilterBarProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"));

  const paletteVars = (theme.vars || theme).palette;
  const inputSx = {
    "& .MuiOutlinedInput-root": {
      borderRadius: "12px",
      backgroundColor: paletteVars.background.paper,
      border: `1px solid ${paletteVars.divider}`,
      boxShadow: `0 2px 8px rgba(${paletteVars.primary.mainChannel} / 0.06)`,
      transition: "all 0.2s ease",
      "& fieldset": { border: "none" },
      "&:hover": {
        boxShadow: `0 4px 16px rgba(${paletteVars.primary.mainChannel} / 0.12)`,
      },
      "&.Mui-focused": {
        boxShadow: `0 0 0 2px rgba(${paletteVars.primary.mainChannel} / 0.19)`,
        borderColor: paletteVars.primary.main,
      },
      ...theme.applyStyles("dark", {
        boxShadow: "0 2px 8px rgba(0,0,0,0.20)",
        "&:hover": { boxShadow: "0 4px 16px rgba(0,0,0,0.35)" },
      }),
    },
    "& .MuiInputBase-input": {
      py: 1.5,
      fontSize: "0.95rem",
    },
  };

  return (
    <Box sx={{ mb: 4 }}>
      {/* Row 1: Search + Tabs */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: { xs: "column", md: "row" },
          gap: 2,
          px: { xs: 1, md: 0 },
          mb: filters && filters.length > 0 ? 2 : 0,
        }}
      >
        {/* Search */}
        <Box sx={{ width: { xs: "100%", md: "340px" }, flexShrink: 0 }}>
          <ModernTextField
            kind="search"
            fullWidth
            variant="outlined"
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={onSearchChange}
            sx={inputSx}
          />
        </Box>

        {/* Tabs */}
        <Box sx={{ flexShrink: 0, width: { xs: "100%", md: "auto" } }}>
          <ModernTabs
            value={activeTab}
            onChange={onTabChange}
            fullWidth={isMobile}
            items={tabs.map((tab, index) => ({
              value: index,
              label: (
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.8 }}>
                  <span>{tab.label}</span>
                  <Box
                    component="span"
                    sx={{
                      px: 0.9,
                      py: 0.3,
                      bgcolor:
                        tab.badgeColor === "error"
                          ? "error.main"
                          : tab.badgeColor === "success"
                            ? "success.main"
                            : tab.badgeColor === "warning"
                              ? "warning.main"
                              : "primary.main",
                      color: "common.white",
                      borderRadius: "10px",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      minWidth: 18,
                      textAlign: "center",
                      lineHeight: 1.6,
                    }}
                  >
                    {tab.count}
                  </Box>
                </Box>
              ),
            }))}
          />
        </Box>
      </Box>

      {/* Row 2: Category/Tag chips */}
      {filters && filters.length > 0 && (
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: 1,
            justifyContent: "center",
            px: { xs: 1, md: 0 },
          }}
        >
          {filters.map((f) => {
            const active = activeFilters.includes(f.value);
            return (
              <Chip
                key={f.value}
                label={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                    <span>{f.label}</span>
                    {f.count !== undefined && (
                      <Typography
                        component="span"
                        sx={{
                          fontSize: "0.68rem",
                          fontWeight: 700,
                          opacity: 0.75,
                        }}
                      >
                        {f.count}
                      </Typography>
                    )}
                  </Box>
                }
                onClick={() => onFilterToggle?.(f.value)}
                size="small"
                sx={{
                  borderRadius: "8px",
                  fontWeight: 600,
                  fontSize: "0.8rem",
                  height: 30,
                  border: `1px solid ${active ? paletteVars.primary.main : paletteVars.divider}`,
                  backgroundColor: active
                    ? `rgba(${paletteVars.primary.mainChannel} / 0.09)`
                    : "transparent",
                  color: active ? paletteVars.primary.main : paletteVars.text.secondary,
                  transition: "all 0.18s ease",
                  "&:hover": {
                    backgroundColor: active
                      ? `rgba(${paletteVars.primary.mainChannel} / 0.16)`
                      : paletteVars.action.hover,
                    borderColor: paletteVars.primary.main,
                  },
                  cursor: "pointer",
                }}
              />
            );
          })}
        </Box>
      )}
    </Box>
  );
}
