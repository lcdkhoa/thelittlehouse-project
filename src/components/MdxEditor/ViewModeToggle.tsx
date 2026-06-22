"use client";

import { memo } from "react";
import { Box, Tooltip } from "@mui/material";
import EditNoteOutlinedIcon from "@mui/icons-material/EditNoteOutlined";
import VerticalSplitOutlinedIcon from "@mui/icons-material/VerticalSplitOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import { edt } from "./utils/editorTokens";

// ─── View Mode ────────────────────────────────────────────────────────────────
export type ViewMode = "editor" | "split" | "preview";

const MODES: { value: ViewMode; label: string; tip: string; Icon: typeof EditNoteOutlinedIcon }[] =
  [
    { value: "editor", label: "Editor", tip: "Chỉ trình soạn thảo", Icon: EditNoteOutlinedIcon },
    {
      value: "split",
      label: "Split",
      tip: "Soạn thảo + Preview (Ctrl+P)",
      Icon: VerticalSplitOutlinedIcon,
    },
    { value: "preview", label: "Preview", tip: "Chỉ xem trước", Icon: VisibilityOutlinedIcon },
  ];

interface ViewModeToggleProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
}

/**
 * ViewModeToggle — premium segmented control replacing the old standalone
 * preview toggle. A sliding indigo pill marks the active mode.
 */
function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  const activeIndex = MODES.findIndex((m) => m.value === value);

  return (
    <Box
      role="tablist"
      aria-label="Chế độ hiển thị"
      sx={{
        position: "relative",
        display: "inline-flex",
        p: "3px",
        borderRadius: "10px",
        background: (theme) => edt(theme).surface.raised,
        border: (theme) => `1px solid ${edt(theme).accent.border}`,
      }}
    >
      {/* Sliding active indicator */}
      <Box
        aria-hidden
        sx={{
          position: "absolute",
          top: "3px",
          bottom: "3px",
          left: "3px",
          width: `calc((100% - 6px) / ${MODES.length})`,
          transform: `translateX(${activeIndex * 100}%)`,
          borderRadius: "8px",
          background: (theme) => edt(theme).surface.panel,
          boxShadow: (theme) =>
            theme.palette.mode === "light"
              ? "0 1px 4px rgba(79,70,229,0.18)"
              : "0 1px 6px rgba(0,0,0,0.5)",
          border: (theme) => `1px solid ${edt(theme).accent.borderSoft}`,
          transition: "transform 0.28s cubic-bezier(0.16, 1, 0.3, 1)",
          zIndex: 0,
        }}
      />
      {MODES.map(({ value: v, label, tip, Icon }) => {
        const active = v === value;
        return (
          <Tooltip key={v} title={tip} arrow>
            <Box
              role="tab"
              aria-selected={active}
              onClick={() => onChange(v)}
              id={`view-mode-${v}`}
              sx={{
                position: "relative",
                zIndex: 1,
                display: "flex",
                alignItems: "center",
                gap: 0.6,
                px: 1.25,
                py: 0.5,
                borderRadius: "8px",
                cursor: "pointer",
                userSelect: "none",
                fontSize: "0.72rem",
                fontWeight: 700,
                letterSpacing: "0.01em",
                lineHeight: 1,
                color: (theme) => (active ? edt(theme).accent.main : theme.palette.text.secondary),
                transition: "color 0.2s ease",
                "&:hover": {
                  color: (theme) => edt(theme).accent.main,
                },
                "& svg": { fontSize: 17 },
              }}
            >
              <Icon fontSize="inherit" />
              <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
                {label}
              </Box>
            </Box>
          </Tooltip>
        );
      })}
    </Box>
  );
}

export default memo(ViewModeToggle);
