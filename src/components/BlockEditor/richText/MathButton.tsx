"use client";

import { Calculate } from "@mui/icons-material";
import { IconButton, Menu, MenuItem, Tooltip } from "@mui/material";
import type { Editor } from "@tiptap/react";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Toolbar entry for inserting math. Offers inline vs block (display) formula;
 * the inserted node mounts the MathLive visual editor (see MathNode).
 */
export default function MathButton({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);

  const insert = (type: "mathInline" | "mathBlock") => {
    editor
      .chain()
      .focus()
      .insertContent({ type, attrs: { latex: "" } })
      .run();
    setAnchor(null);
  };

  return (
    <>
      <Tooltip title={t("editor.toolbar.math")}>
        <span>
          <IconButton
            size="small"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => setAnchor(e.currentTarget)}
            sx={{ color: "text.secondary" }}
          >
            <Calculate fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        <MenuItem onClick={() => insert("mathInline")}>{t("editor.math.inline")}</MenuItem>
        <MenuItem onClick={() => insert("mathBlock")}>{t("editor.math.block")}</MenuItem>
      </Menu>
    </>
  );
}
