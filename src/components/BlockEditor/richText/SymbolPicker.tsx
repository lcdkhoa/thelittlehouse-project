"use client";

import { CalculatorIcon } from "@/components/icons";
import { Box, IconButton, Popover, Tooltip } from "@mui/material";
import ModernTabs from "@/components/ModernTabs";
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
            <ModernPremiumFeature allowed={allowed} icon={<CalculatorIcon />} />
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
        <Box sx={{ p: 1, pb: 0 }}>
          <ModernTabs
            value={group}
            onChange={setGroup}
            fullWidth
            ariaLabel={t("editor.toolbar.symbol")}
            sx={{ "& .MuiToggleButton-root": { px: 0.5, fontSize: "var(--lh-text-xs)" } }}
            items={SYMBOL_GROUP_ORDER.map((key) => ({
              value: key,
              label: t(`editor.symbolGroups.${key}`),
            }))}
          />
        </Box>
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
