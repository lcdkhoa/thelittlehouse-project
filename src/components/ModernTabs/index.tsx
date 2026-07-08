"use client";

import { Stack, ToggleButton, ToggleButtonGroup } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { radius } from "@/styles/brand.config";

// ── Types ──────────────────────────────────────────────────────────────

export interface ModernTabItem<T extends string | number> {
  /** Stable value emitted through `onChange` when the tab is selected. */
  value: T;
  /** Visible label (string or node). */
  label: ReactNode;
  /** Optional leading icon, rendered before the label. */
  icon?: ReactNode;
  disabled?: boolean;
  /** Optional element id (e.g. to pair with an `aria-controls` panel). */
  id?: string;
  /** id of the panel this tab controls, for assistive tech. */
  "aria-controls"?: string;
}

export interface ModernTabsProps<T extends string | number> {
  items: ModernTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Stretch the tabs to fill the container width (equal segments). */
  fullWidth?: boolean;
  size?: "small" | "medium";
  /** Accessible name for the tab group. */
  ariaLabel?: string;
  sx?: SxProps<Theme>;
}

// ── Component ──────────────────────────────────────────────────────────

/**
 * ModernTabs — a segmented-pill tab control (Playful-Editorial §6), matching the
 * course-settings "Giao diện / Màu nền" ToggleButtonGroup look. Fully theme-aware
 * (every color pulls from semantic palette tokens) with optional leading icons.
 *
 * Controlled only: pass `value` + `onChange`. Deselecting is not allowed —
 * clicking the active tab is a no-op, matching normal tab semantics.
 *
 * @example
 * ```tsx
 * <ModernTabs
 *   value={tab}
 *   onChange={setTab}
 *   fullWidth
 *   ariaLabel="Classroom sections"
 *   items={[
 *     { value: 0, label: "Announcements", icon: <CampaignOutlined /> },
 *     { value: 1, label: "Co-teachers", icon: <PeopleOutlined /> },
 *   ]}
 * />
 * ```
 */
export default function ModernTabs<T extends string | number>({
  items,
  value,
  onChange,
  fullWidth = false,
  size = "small",
  ariaLabel,
  sx,
}: ModernTabsProps<T>) {
  return (
    <ToggleButtonGroup
      exclusive
      fullWidth={fullWidth}
      size={size}
      value={value}
      aria-label={ariaLabel}
      onChange={(_, v: T | null) => {
        // Reject null (clicking the active segment) so a tab is always selected.
        if (v !== null && v !== value) onChange(v);
      }}
      sx={{
        // Rounded "track" that hosts the segments.
        p: 0.5,
        gap: 0.5,
        borderRadius: `${radius.sm}px`,
        border: "1px solid",
        borderColor: "divider",
        backgroundColor: "action.hover",
        "& .MuiToggleButtonGroup-grouped": {
          m: 0,
          border: 0,
          borderRadius: `${radius.xs}px !important`,
        },
        "& .MuiToggleButton-root": {
          textTransform: "none",
          fontWeight: 700,
          fontSize: { xs: "0.8125rem", sm: "0.875rem" },
          lineHeight: 1.3,
          py: { xs: 0.75, sm: 1 },
          px: { xs: 1.25, sm: 2 },
          color: "text.secondary",
          transition: "background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease",
          "&:hover": {
            backgroundColor: "action.selected",
          },
          "&.Mui-selected": {
            color: "primary.main",
            backgroundColor: "background.paper",
            boxShadow: 1,
            "&:hover": {
              backgroundColor: "background.paper",
            },
          },
          "&.Mui-disabled": {
            color: "text.disabled",
            border: 0,
          },
        },
        ...sx,
      }}
    >
      {items.map((item) => (
        <ToggleButton
          key={String(item.value)}
          value={item.value}
          disabled={item.disabled}
          id={item.id}
          aria-controls={item["aria-controls"]}
        >
          {item.icon ? (
            <Stack
              direction="row"
              spacing={0.75}
              sx={{ alignItems: "center", justifyContent: "center" }}
            >
              <Stack
                component="span"
                sx={{ "& svg": { fontSize: 18, display: "block" } }}
              >
                {item.icon}
              </Stack>
              <span>{item.label}</span>
            </Stack>
          ) : (
            item.label
          )}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
