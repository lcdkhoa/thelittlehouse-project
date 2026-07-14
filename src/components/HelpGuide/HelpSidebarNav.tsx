"use client";

import { Box } from "@mui/material";
import HelpNavList from "./HelpNavList";
import { HELP_RAIL_WIDTH } from "./constants";
import { HEADER_HEIGHT } from "@/components/Header/visibility";
import { useTranslation } from "@/contexts/LocaleContext";
import type { HelpNavCategory, HelpSearchEntry } from "@/lib/help-content";

interface HelpSidebarNavProps {
  categories: HelpNavCategory[];
  searchIndex: HelpSearchEntry[];
}

/**
 * The docked navigation rail — fixed to the viewport's left edge under the
 * header, scrolling on its own. Hidden below `md`, where `HelpMobileNav` shows
 * the same `HelpNavList` in a drawer.
 */
export default function HelpSidebarNav({ categories, searchIndex }: HelpSidebarNavProps) {
  const { t } = useTranslation();

  return (
    <Box
      component="nav"
      aria-label={t("help.nav.label")}
      sx={{
        display: { xs: "none", md: "block" },
        position: "fixed",
        top: `${HEADER_HEIGHT}px`,
        left: 0,
        bottom: 0,
        width: HELP_RAIL_WIDTH,
        overflowY: "auto",
        overscrollBehavior: "contain",
        borderRight: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        px: 1.5,
        py: 2.5,
        zIndex: (theme) => theme.zIndex.appBar - 1,
      }}
    >
      <HelpNavList categories={categories} searchIndex={searchIndex} />
    </Box>
  );
}
