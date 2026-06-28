"use client";

import {
  FormatColorReset,
  FormatColorText,
  BorderColor as HighlightIcon,
} from "@mui/icons-material";
import { Box, Divider, IconButton, Popover, Tooltip } from "@mui/material";
import type { Editor } from "@tiptap/react";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { HIGHLIGHT_COLORS, type RichColor, TEXT_COLORS } from "./palette";

/**
 * Swatch dropdown for the curated text-color / highlight palette (Phase A).
 * No free-form hex picker — colors are the dark-mode-safe `var(--rc-*)` set
 * from palette.ts; the renderer mirrors the same allowlist. See
 * docs/editor-rich-content.md (decision A1).
 */
export default function ColorMenu({
  editor,
  kind,
}: {
  editor: Editor;
  kind: "text" | "highlight";
}) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);

  const colors = kind === "text" ? TEXT_COLORS : HIGHLIGHT_COLORS;
  const title = kind === "text" ? t("editor.toolbar.textColor") : t("editor.toolbar.highlight");
  const clearTitle =
    kind === "text" ? t("editor.toolbar.clearColor") : t("editor.toolbar.clearHighlight");

  const isActive = (c: RichColor) =>
    kind === "text"
      ? editor.isActive("textStyle", { color: c.value })
      : editor.isActive("highlight", { color: c.value });

  const anyActive = kind === "text" ? editor.isActive("textStyle") : editor.isActive("highlight");

  const apply = (c: RichColor) => {
    if (kind === "text") editor.chain().focus().setColor(c.value).run();
    else editor.chain().focus().toggleHighlight({ color: c.value }).run();
    setAnchor(null);
  };

  const clear = () => {
    if (kind === "text") editor.chain().focus().unsetColor().run();
    else editor.chain().focus().unsetHighlight().run();
    setAnchor(null);
  };

  return (
    <>
      <Tooltip title={title}>
        <span>
          <IconButton
            size="small"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => setAnchor(e.currentTarget)}
            sx={{
              color: anyActive ? "primary.main" : "text.secondary",
              bgcolor: anyActive ? "action.selected" : "transparent",
            }}
          >
            {kind === "text" ? (
              <FormatColorText fontSize="small" />
            ) : (
              <HighlightIcon fontSize="small" />
            )}
          </IconButton>
        </span>
      </Tooltip>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{ paper: { sx: { p: 1, borderRadius: 2 } } }}
      >
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 0.5 }}>
          {colors.map((c) => (
            <Box
              key={c.key}
              role="button"
              tabIndex={0}
              aria-label={c.key}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => apply(c)}
              sx={{
                width: 26,
                height: 26,
                borderRadius: 1,
                cursor: "pointer",
                // For text colors show the glyph color on a neutral chip; for
                // highlights show the tint itself.
                ...(kind === "text"
                  ? {
                      color: c.value,
                      bgcolor: "action.hover",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 800,
                      fontSize: 14,
                    }
                  : { bgcolor: c.value }),
                outline: isActive(c) ? "2px solid" : "1px solid",
                outlineColor: isActive(c) ? "primary.main" : "divider",
              }}
            >
              {kind === "text" ? "A" : null}
            </Box>
          ))}
        </Box>
        <Divider sx={{ my: 0.75 }} />
        <Box
          role="button"
          tabIndex={0}
          onMouseDown={(e) => e.preventDefault()}
          onClick={clear}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 1,
            py: 0.5,
            borderRadius: 1,
            cursor: "pointer",
            color: "text.secondary",
            fontSize: 13,
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <FormatColorReset fontSize="small" />
          {clearTitle}
        </Box>
      </Popover>
    </>
  );
}
