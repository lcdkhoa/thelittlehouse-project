"use client";

import type { ReactNode } from "react";
import { Box, Typography, Tooltip, IconButton, Badge } from "@mui/material";
import MenuBookRoundedIcon from "@mui/icons-material/MenuBookRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import { edt } from "./utils/editorTokens";
import ViewModeToggle, { type ViewMode } from "./ViewModeToggle";
import EditorStats from "./EditorStats";
import type { MdxEditorType } from "./MDXEditor";

interface EditorHeaderProps {
  type: MdxEditorType;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  onToggleMetadata: () => void;
  metadataOpen: boolean;
  /** Whether the metadata form has unfilled essentials (for the badge dot). */
  metadataIncomplete?: boolean;
  /** Save / Create action (the EditorExport button). */
  saveSlot: ReactNode;
}

/**
 * EditorHeader — premium top bar for the MDX editor.
 *
 * Left:  branded icon tile + title + content-type chip + live stats.
 * Right: view-mode segmented control · metadata (settings) toggle · save action.
 *
 * The live word/char counter lives in <EditorStats>, which subscribes to the
 * content store on its own — so this header does NOT re-render while typing.
 */
export default function EditorHeader({
  type,
  viewMode,
  onViewModeChange,
  onToggleMetadata,
  metadataOpen,
  metadataIncomplete = false,
  saveSlot,
}: EditorHeaderProps) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1.5,
        px: { xs: 1.5, md: 2.5 },
        py: 1,
        minHeight: 56,
        borderBottom: (theme) => `1px solid ${edt(theme).accent.border}`,
        background: (theme) => edt(theme).surface.chrome,
        backdropFilter: "blur(14px)",
        zIndex: 20,
      }}
    >
      {/* ── Branded icon tile ── */}
      <Box
        sx={{
          width: 34,
          height: 34,
          borderRadius: "10px",
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          color: "#fff",
          background: (theme) => edt(theme).accent.gradient,
          boxShadow: (theme) =>
            theme.palette.mode === "light"
              ? "0 4px 12px rgba(79,70,229,0.32)"
              : "0 4px 12px rgba(0,0,0,0.5)",
          "& svg": { fontSize: 20 },
        }}
      >
        <MenuBookRoundedIcon fontSize="inherit" />
      </Box>

      {/* ── Title + type ── */}
      <Box sx={{ minWidth: 0 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
          <Typography
            sx={{
              fontWeight: 800,
              fontSize: "0.95rem",
              letterSpacing: "-0.01em",
              lineHeight: 1.1,
              color: "text.primary",
            }}
          >
            MDX Editor
          </Typography>
          <Box
            component="span"
            sx={{
              px: 0.75,
              py: 0.2,
              borderRadius: "6px",
              fontSize: "0.58rem",
              fontWeight: 800,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: (theme) => edt(theme).accent.main,
              background: (theme) => edt(theme).accent.soft,
            }}
          >
            {type === "blogs" ? "Blog" : "Learning"}
          </Box>
        </Box>
      </Box>

      {/* ── Live stats (self-subscribing leaf) ── */}
      <Box sx={{ ml: 0.5 }}>
        <EditorStats />
      </Box>

      <Box sx={{ flex: 1 }} />

      {/* ── View mode segmented control ── */}
      <ViewModeToggle value={viewMode} onChange={onViewModeChange} />

      {/* ── Metadata (settings) toggle ── */}
      <Tooltip title={metadataOpen ? "Đóng metadata" : "Mở metadata / frontmatter"} arrow>
        <IconButton
          onClick={onToggleMetadata}
          id="toggle-metadata"
          sx={{
            borderRadius: "10px",
            width: 38,
            height: 38,
            color: (theme) =>
              metadataOpen ? edt(theme).accent.main : theme.palette.text.secondary,
            border: (theme) =>
              `1px solid ${metadataOpen ? edt(theme).accent.border : "transparent"}`,
            background: (theme) => (metadataOpen ? edt(theme).accent.soft : "transparent"),
            transition: "all 0.18s ease",
            "&:hover": {
              background: (theme) => edt(theme).accent.soft,
              color: (theme) => edt(theme).accent.main,
            },
          }}
        >
          <Badge
            variant="dot"
            invisible={!metadataIncomplete}
            sx={{ "& .MuiBadge-dot": { backgroundColor: "#EAA800", top: 2, right: 2 } }}
          >
            <TuneRoundedIcon fontSize="small" />
          </Badge>
        </IconButton>
      </Tooltip>

      {/* ── Save / Create ── */}
      {saveSlot}
    </Box>
  );
}
