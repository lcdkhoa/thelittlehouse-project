"use client";

import { Functions } from "@mui/icons-material";
import { Box, IconButton, Popover, Tab, Tabs, Tooltip } from "@mui/material";
import type { Editor } from "@tiptap/react";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { SYMBOL_GROUP_ORDER, SYMBOL_GROUPS, type SymbolGroupKey } from "./symbols";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";
import { FEATURES } from "@/configs/features";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";

/**
 * Popover that inserts a Unicode symbol as plain text (Phase A). Grouped into
 * Math / Greek / Arrows / Chemistry tabs. See docs/editor-rich-content.md.
 */
export default function SymbolPicker({ editor }: { editor: Editor }) {
  const { t } = useTranslation();
  const [anchor, setAnchor] = useState<null | HTMLElement>(null);
  const [group, setGroup] = useState<SymbolGroupKey>("math");

  const { allowed } = useFeature(FEATURES.RICH_EDITOR_MATH);
  const { openUpgrade } = useEntitlements();
  const handleClick = (ch: string) => {
    if (!allowed) {
      openUpgrade(FEATURES.RICH_EDITOR_MATH);
      return;
    }
    insert(ch);
  };
  const handleOpenPopover = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!allowed) {
      openUpgrade(FEATURES.RICH_EDITOR_MATH);
      return;
    }
    setAnchor(e.currentTarget);
  };

  const insert = (ch: string) => {
    editor.chain().focus().insertContent(ch).run();
  };

  return (
    <>
      <Tooltip title={t("editor.toolbar.symbol")}>
        <span>
          <IconButton
            size="small"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleOpenPopover}
            sx={{ color: "text.secondary" }}
          >
            <ModernPremiumFeature allowed={allowed} icon={<Functions />} />
          </IconButton>
        </span>
      </Tooltip>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        slotProps={{ paper: { sx: { borderRadius: 2, width: 300 } } }}
      >
        <Tabs
          value={group}
          onChange={(_, v) => setGroup(v as SymbolGroupKey)}
          variant="fullWidth"
          sx={{ minHeight: 36, "& .MuiTab-root": { minHeight: 36, fontSize: 12, py: 0.5 } }}
        >
          {SYMBOL_GROUP_ORDER.map((key) => (
            <Tab key={key} value={key} label={t(`editor.symbolGroups.${key}`)} />
          ))}
        </Tabs>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(8, 1fr)",
            gap: 0.25,
            p: 1,
            maxHeight: 240,
            overflowY: "auto",
          }}
        >
          {SYMBOL_GROUPS[group].map((ch, i) => (
            <Box
              key={`${ch}-${i}`}
              role="button"
              tabIndex={0}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleClick(ch)}
              sx={{
                height: 30,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 1,
                cursor: "pointer",
                fontSize: 17,
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              {ch}
            </Box>
          ))}
        </Box>
      </Popover>
    </>
  );
}
