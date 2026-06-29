"use client";

import { CalculateOutlined } from "@mui/icons-material";
import { IconButton, Tooltip } from "@mui/material";
import type { Editor } from "@tiptap/react";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Toolbar entry for inserting math. Offers inline vs block (display) formula;
 * the inserted node mounts the MathLive visual editor (see MathNode).
 */
export default function MathButton({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const active = editor.isActive("mathInline");

  const insert = () => {
    editor
      .chain()
      .focus()
      .insertContent({ type: "mathInline", attrs: { latex: "" } })
      .insertContent(" ")
      .run();
  };

  return (
    <Tooltip title={t("editor.toolbar.math")}>
      <span>
        <IconButton
          size="small"
          onMouseDown={(e) => e.preventDefault()}
          onClick={insert}
          sx={{
            color: active ? "primary.contrastText" : "text.secondary",
            bgcolor: active ? "primary.light" : "transparent",
            "&:hover": {
              bgcolor: active ? "primary.light" : "action.hover",
            },
          }}
        >
          <CalculateOutlined fontSize="small" />
        </IconButton>
      </span>
    </Tooltip>
  );
}
