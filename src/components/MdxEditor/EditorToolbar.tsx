"use client";

import type { ReactNode, RefObject } from "react";
import { memo, useState } from "react";
import { Box, IconButton, Tooltip, Menu, MenuItem, ListItemText, Typography } from "@mui/material";
import FormatBoldIcon from "@mui/icons-material/FormatBold";
import FormatItalicIcon from "@mui/icons-material/FormatItalic";
import CodeIcon from "@mui/icons-material/Code";
import FormatListBulletedIcon from "@mui/icons-material/FormatListBulleted";
import FormatListNumberedIcon from "@mui/icons-material/FormatListNumbered";
import FormatAlignLeftIcon from "@mui/icons-material/FormatAlignLeft";
import FormatAlignCenterIcon from "@mui/icons-material/FormatAlignCenter";
import FormatAlignRightIcon from "@mui/icons-material/FormatAlignRight";
import ImageRoundedIcon from "@mui/icons-material/ImageRounded";
import VideocamRoundedIcon from "@mui/icons-material/VideocamRounded";
import LightbulbOutlinedIcon from "@mui/icons-material/LightbulbOutlined";
import HorizontalRuleIcon from "@mui/icons-material/HorizontalRule";
import FormatQuoteIcon from "@mui/icons-material/FormatQuote";
import TitleRoundedIcon from "@mui/icons-material/TitleRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import { edt } from "./utils/editorTokens";
import type { EditorCanvasHandle } from "./EditorCanvas";

// ─── Heading options ──────────────────────────────────────────────────────────
const HEADINGS = [
  { label: "Heading 1", prefix: "# ", hint: "H1", size: "1.05rem" },
  { label: "Heading 2", prefix: "## ", hint: "H2", size: "0.95rem" },
  { label: "Heading 3", prefix: "### ", hint: "H3", size: "0.85rem" },
];

// ─── Props ───────────────────────────────────────────────────────────────────
interface EditorToolbarProps {
  editorRef: RefObject<EditorCanvasHandle | null>;
  onInsertImage: () => void;
  onInsertVideo: () => void;
}

/**
 * EditorToolbar — clustered, premium formatting toolbar.
 *
 * Buttons are grouped into soft "pill" clusters (text · block · align · insert)
 * for faster visual scanning. Headings collapse into a single dropdown.
 * Communicates with EditorCanvas via `editorRef.current.insertText(before, after)`.
 */
function EditorToolbar({ editorRef, onInsertImage, onInsertVideo }: EditorToolbarProps) {
  const [headingAnchor, setHeadingAnchor] = useState<null | HTMLElement>(null);

  const insert = (before: string, after = "") => editorRef.current?.insertText(before, after);

  const pickHeading = (prefix: string) => {
    insert(`\n${prefix}`, "\n");
    setHeadingAnchor(null);
  };

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        px: { xs: 1, md: 2 },
        py: 0.85,
        borderBottom: (theme) => `1px solid ${edt(theme).accent.border}`,
        background: (theme) => edt(theme).surface.chrome,
        backdropFilter: "blur(10px)",
        flexWrap: "wrap",
        minHeight: 52,
      }}
    >
      {/* ── Cluster: Text ── */}
      <Cluster>
        <ToolBtn tip="Bold (Ctrl+B)" onClick={() => insert("**", "**")} id="editor-btn-bold">
          <FormatBoldIcon fontSize="small" />
        </ToolBtn>
        <ToolBtn tip="Italic (Ctrl+I)" onClick={() => insert("*", "*")} id="editor-btn-italic">
          <FormatItalicIcon fontSize="small" />
        </ToolBtn>
        <ToolBtn tip="Inline code" onClick={() => insert("`", "`")} id="editor-btn-inline-code">
          <CodeIcon fontSize="small" />
        </ToolBtn>
      </Cluster>

      {/* ── Cluster: Block ── */}
      <Cluster>
        <Tooltip title="Tiêu đề" arrow>
          <Box
            component="button"
            onClick={(e: React.MouseEvent<HTMLElement>) => setHeadingAnchor(e.currentTarget)}
            id="editor-btn-heading"
            sx={{
              ...clusterBtnBase,
              display: "flex",
              alignItems: "center",
              gap: 0.1,
              px: 0.75,
              width: "auto",
              color: (theme) => theme.palette.text.secondary,
              transition: "all 0.15s ease",
              "&:hover": {
                background: (theme) => edt(theme).accent.soft,
                color: (theme) => edt(theme).accent.main,
              },
            }}
          >
            <TitleRoundedIcon fontSize="small" />
            <ExpandMoreRoundedIcon sx={{ fontSize: 14, opacity: 0.7 }} />
          </Box>
        </Tooltip>
        <ToolBtn
          tip="Danh sách dấu chấm"
          onClick={() => insert("\n- ", "")}
          id="editor-btn-bullet-list"
        >
          <FormatListBulletedIcon fontSize="small" />
        </ToolBtn>
        <ToolBtn
          tip="Danh sách số"
          onClick={() => insert("\n1. ", "")}
          id="editor-btn-numbered-list"
        >
          <FormatListNumberedIcon fontSize="small" />
        </ToolBtn>
        <ToolBtn tip="Blockquote" onClick={() => insert("\n> ", "")} id="editor-btn-blockquote">
          <FormatQuoteIcon fontSize="small" />
        </ToolBtn>
      </Cluster>

      {/* ── Cluster: Align ── */}
      <Cluster>
        <ToolBtn
          tip="Căn trái"
          onClick={() => insert("\n<AlignLeft>\n\n", "\n\n</AlignLeft>\n")}
          id="editor-btn-align-left"
        >
          <FormatAlignLeftIcon fontSize="small" />
        </ToolBtn>
        <ToolBtn
          tip="Căn giữa"
          onClick={() => insert("\n<AlignCenter>\n\n", "\n\n</AlignCenter>\n")}
          id="editor-btn-align-center"
        >
          <FormatAlignCenterIcon fontSize="small" />
        </ToolBtn>
        <ToolBtn
          tip="Căn phải"
          onClick={() => insert("\n<AlignRight>\n\n", "\n\n</AlignRight>\n")}
          id="editor-btn-align-right"
        >
          <FormatAlignRightIcon fontSize="small" />
        </ToolBtn>
      </Cluster>

      {/* ── Cluster: Insert ── */}
      <Cluster>
        <ToolBtn
          tip="Callout (Tip)"
          onClick={() => insert('\n<Callout type="tip">\n\n', "\n\n</Callout>\n")}
          id="editor-btn-callout"
        >
          <LightbulbOutlinedIcon fontSize="small" />
        </ToolBtn>
        <ToolBtn
          tip="Đường kẻ ngang"
          onClick={() => insert("\n\n---\n\n", "")}
          id="editor-btn-divider"
        >
          <HorizontalRuleIcon fontSize="small" />
        </ToolBtn>
        <ToolBtn tip="Chèn hình ảnh" onClick={onInsertImage} accent id="editor-btn-insert-image">
          <ImageRoundedIcon fontSize="small" />
        </ToolBtn>
        <ToolBtn tip="Chèn video" onClick={onInsertVideo} accent id="editor-btn-insert-video">
          <VideocamRoundedIcon fontSize="small" />
        </ToolBtn>
      </Cluster>

      {/* ── Heading menu ── */}
      <Menu
        anchorEl={headingAnchor}
        open={Boolean(headingAnchor)}
        onClose={() => setHeadingAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{
          paper: {
            sx: {
              mt: 0.5,
              borderRadius: "12px",
              minWidth: 180,
              border: (theme) => `1px solid ${edt(theme).accent.border}`,
              backgroundImage: "none",
            },
          },
        }}
      >
        {HEADINGS.map((h) => (
          <MenuItem
            key={h.hint}
            onClick={() => pickHeading(h.prefix)}
            id={`editor-btn-heading-${h.hint.toLowerCase()}`}
            sx={{ borderRadius: "8px", mx: 0.5, my: 0.25 }}
          >
            <ListItemText
              primary={h.label}
              slotProps={{
                primary: { sx: { fontWeight: 700, fontSize: h.size, lineHeight: 1.3 } },
              }}
            />
            <Typography variant="caption" sx={{ color: "text.disabled", fontWeight: 700, ml: 2 }}>
              {h.hint}
            </Typography>
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
}

// ─── Cluster wrapper ──────────────────────────────────────────────────────────
function Cluster({ children }: { children: ReactNode }) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.25,
        p: 0.4,
        borderRadius: "10px",
        background: (theme) => edt(theme).surface.raised,
      }}
    >
      {children}
    </Box>
  );
}

// ─── Toolbar button ───────────────────────────────────────────────────────────
const clusterBtnBase = {
  border: "none",
  cursor: "pointer",
  background: "transparent",
  color: "inherit",
  borderRadius: "7px",
  minWidth: 30,
  height: 30,
  display: "grid",
  placeItems: "center",
} as const;

function ToolBtn({
  tip,
  onClick,
  children,
  accent = false,
  id,
}: {
  tip: string;
  onClick: () => void;
  children: ReactNode;
  accent?: boolean;
  id?: string;
}) {
  return (
    <Tooltip title={tip} arrow>
      <IconButton
        size="small"
        onClick={onClick}
        id={id}
        sx={{
          borderRadius: "7px",
          width: 30,
          height: 30,
          color: (theme) => (accent ? edt(theme).accent.main : theme.palette.text.secondary),
          transition: "all 0.15s ease",
          "&:hover": {
            background: (theme) => edt(theme).accent.soft,
            color: (theme) => edt(theme).accent.main,
          },
        }}
      >
        {children}
      </IconButton>
    </Tooltip>
  );
}

// Memoized: with stable callbacks from the parent, the toolbar (and its many
// tooltips) never re-renders while the user types.
export default memo(EditorToolbar);
