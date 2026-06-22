"use client";

import type { Dispatch, SetStateAction } from "react";
import { Box, Drawer, Typography, IconButton, Tooltip } from "@mui/material";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import { edt } from "./utils/editorTokens";
import EditorMetadata, { type ArticleMetadata } from "./EditorMetadata";

interface MetadataDrawerProps {
  open: boolean;
  onClose: () => void;
  metadata: ArticleMetadata;
  onChange: Dispatch<SetStateAction<ArticleMetadata>>;
  imageUploadEndpoint: string;
}

/**
 * MetadataDrawer — right slide-over panel hosting the frontmatter form.
 *
 * Moving metadata out of the vertical stack returns the full canvas height to
 * the writing surface (Ghost / Notion style), while keeping all fields one tap
 * away behind the header's settings button.
 */
export default function MetadataDrawer({
  open,
  onClose,
  metadata,
  onChange,
  imageUploadEndpoint,
}: MetadataDrawerProps) {
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      // Keep the form mounted so field state/scroll persist between opens.
      keepMounted
      ModalProps={{ keepMounted: true }}
      slotProps={{
        paper: {
          sx: {
            width: { xs: "100%", sm: 440 },
            maxWidth: "100%",
            backgroundImage: "none",
            background: (theme) => edt(theme).surface.page,
            borderLeft: (theme) => `1px solid ${edt(theme).accent.border}`,
          },
        },
      }}
    >
      <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
        {/* ── Drawer header ── */}
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.25,
            px: 2.5,
            py: 1.75,
            borderBottom: (theme) => `1px solid ${edt(theme).accent.border}`,
            background: (theme) => edt(theme).surface.chrome,
            backdropFilter: "blur(14px)",
            position: "sticky",
            top: 0,
            zIndex: 1,
          }}
        >
          <Box
            sx={{
              width: 30,
              height: 30,
              borderRadius: "9px",
              display: "grid",
              placeItems: "center",
              color: (theme) => edt(theme).accent.main,
              background: (theme) => edt(theme).accent.soft,
              "& svg": { fontSize: 17 },
            }}
          >
            <TuneRoundedIcon fontSize="inherit" />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 800, fontSize: "0.9rem", lineHeight: 1.2 }}>
              Metadata
            </Typography>
            <Typography
              variant="caption"
              sx={{ color: "text.disabled", fontSize: "0.66rem", letterSpacing: "0.04em" }}
            >
              Frontmatter của bài viết
            </Typography>
          </Box>
          <Tooltip title="Đóng" arrow>
            <IconButton
              onClick={onClose}
              size="small"
              id="metadata-drawer-close"
              sx={{
                borderRadius: "9px",
                color: "text.secondary",
                "&:hover": {
                  background: (theme) => edt(theme).accent.soft,
                  color: (theme) => edt(theme).accent.main,
                },
              }}
            >
              <CloseRoundedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>

        {/* ── Scrollable form ── */}
        <Box sx={{ flex: 1, overflowY: "auto", overflowX: "hidden" }}>
          <EditorMetadata
            metadata={metadata}
            onChange={onChange}
            imageUploadEndpoint={imageUploadEndpoint}
          />
        </Box>
      </Box>
    </Drawer>
  );
}
