"use client";

import { CalculateOutlined, LockOutlined } from "@mui/icons-material";
import { Badge, IconButton, Tooltip } from "@mui/material";
import type { Editor } from "@tiptap/react";
import { useTranslation } from "@/contexts/LocaleContext";
import { FEATURES } from "@/configs/features";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";

/**
 * Toolbar entry for inserting math. Offers inline vs block (display) formula;
 * the inserted node mounts the MathLive visual editor (see MathNode).
 */
export default function MathButton({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const active = editor.isActive("mathInline");

  // ① Gói hiện tại của user CÓ tính năng này không?
  const { allowed } = useFeature(FEATURES.RICH_EDITOR_MATH);
  // ② Hàm mở popup nâng cấp (đã có sẵn toàn app)
  const { openUpgrade } = useEntitlements();
  const handleClick = () => {
    if (!allowed) {
      openUpgrade(FEATURES.RICH_EDITOR_MATH);
      return;
    }
    insert();
  };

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
          onClick={handleClick}
          sx={{
            color: active ? "primary.contrastText" : "text.secondary",
            bgcolor: active ? "primary.light" : "transparent",
            "&:hover": {
              bgcolor: active ? "primary.light" : "action.hover",
            },
          }}
        >
          {allowed ? (
            <CalculateOutlined />
          ) : (
            <Badge badgeContent={<LockOutlined sx={{ fontSize: 10 }} />}>
              <CalculateOutlined />
            </Badge>
          )}
        </IconButton>
      </span>
    </Tooltip>
  );
}
