"use client";

import { useState } from "react";
import { Box, Button, Drawer } from "@mui/material";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import HelpNavList from "./HelpNavList";
import { HELP_RAIL_WIDTH } from "./constants";
import { useTranslation } from "@/contexts/LocaleContext";
import type { HelpNavCategory, HelpSearchEntry } from "@/lib/help-content";

interface HelpMobileNavProps {
  categories: HelpNavCategory[];
  searchIndex: HelpSearchEntry[];
}

/** Below `md`, the rail collapses into this drawer — same `HelpNavList` inside. */
export default function HelpMobileNav({ categories, searchIndex }: HelpMobileNavProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Box sx={{ display: { xs: "block", md: "none" }, mb: 2.5 }}>
      <Button
        variant="outlined"
        size="small"
        startIcon={<MenuBookOutlined />}
        onClick={() => setIsOpen(true)}
        sx={{ borderColor: "divider", color: "text.primary" }}
      >
        {t("help.nav.label")}
      </Button>

      <Drawer
        open={isOpen}
        onClose={() => setIsOpen(false)}
        anchor="left"
        slotProps={{
          paper: {
            "aria-label": t("help.nav.label"),
            sx: { width: HELP_RAIL_WIDTH, px: 1.5, py: 2.5 },
          },
        }}
      >
        <HelpNavList
          categories={categories}
          searchIndex={searchIndex}
          onNavigate={() => setIsOpen(false)}
        />
      </Drawer>
    </Box>
  );
}
