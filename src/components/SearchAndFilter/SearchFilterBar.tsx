"use client";

import { Search } from "@mui/icons-material";
import {
  Box,
  Chip,
  InputAdornment,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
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
  onTabChange: (event: React.SyntheticEvent, value: number) => void;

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

  const inputSx = {
    "& .MuiOutlinedInput-root": {
      borderRadius: "12px",
      backgroundColor: theme.palette.background.paper,
      border: `1px solid ${theme.palette.mode === "light" ? "#DDE4F5" : "#30363D"}`,
      boxShadow:
        theme.palette.mode === "light"
          ? "0 2px 8px rgba(30,136,229,0.06)"
          : "0 2px 8px rgba(0,0,0,0.20)",
      transition: "all 0.2s ease",
      "& fieldset": { border: "none" },
      "&:hover": {
        boxShadow:
          theme.palette.mode === "light"
            ? "0 4px 16px rgba(30,136,229,0.12)"
            : "0 4px 16px rgba(0,0,0,0.35)",
      },
      "&.Mui-focused": {
        boxShadow: `0 0 0 2px ${theme.palette.primary.main}30`,
        borderColor: theme.palette.primary.main,
      },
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
          <TextField
            fullWidth
            variant="outlined"
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={onSearchChange}
            sx={inputSx}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <Search
                      sx={{
                        color: theme.palette.text.secondary,
                        fontSize: "1.1rem",
                      }}
                    />
                  </InputAdornment>
                ),
              },
            }}
          />
        </Box>

        {/* Tabs */}
        <Box sx={{ flexShrink: 0 }}>
          <Tabs
            value={activeTab}
            onChange={onTabChange}
            variant={isMobile ? "fullWidth" : "standard"}
            sx={{
              "& .MuiTabs-indicator": {
                height: 3,
                borderRadius: "3px 3px 0 0",
                background: `linear-gradient(90deg, ${theme.palette.primary.main} 0%, ${theme.palette.secondary.main} 100%)`,
              },
              "& .MuiTab-root": {
                textTransform: "none",
                fontWeight: 600,
                fontSize: "0.95rem",
                minHeight: 48,
                px: 2.5,
                "&.Mui-selected": { color: theme.palette.primary.main },
                "&:hover": {
                  backgroundColor: theme.palette.action.hover,
                  borderRadius: "8px 8px 0 0",
                },
              },
            }}
          >
            {tabs.map((tab, index) => (
              <Tab
                key={tab.label}
                value={index}
                label={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 0.8 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: "inherit" }}>
                      {tab.label}
                    </Typography>
                    <Box
                      sx={{
                        px: 0.9,
                        py: 0.3,
                        bgcolor:
                          tab.badgeColor === "error"
                            ? theme.palette.error.main
                            : tab.badgeColor === "success"
                              ? theme.palette.success.main
                              : theme.palette.primary.main,
                        color: "white",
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
                }
              />
            ))}
          </Tabs>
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
                  border: `1px solid ${active ? theme.palette.primary.main : theme.palette.mode === "light" ? "#DDE4F5" : "#30363D"}`,
                  backgroundColor: active ? `${theme.palette.primary.main}18` : "transparent",
                  color: active ? theme.palette.primary.main : theme.palette.text.secondary,
                  transition: "all 0.18s ease",
                  "&:hover": {
                    backgroundColor: active
                      ? `${theme.palette.primary.main}28`
                      : theme.palette.action.hover,
                    borderColor: theme.palette.primary.main,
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
