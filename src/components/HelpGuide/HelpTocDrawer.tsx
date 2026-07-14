"use client";

import { useState } from "react";
import { Box, Button, Drawer } from "@mui/material";
import ListOutlined from "@mui/icons-material/ListOutlined";
import HelpTableOfContents from "./HelpTableOfContents";
import { HELP_TOC_WIDTH } from "./constants";
import { useTranslation } from "@/contexts/LocaleContext";

/** Below `lg`, the sticky TOC column is hidden — this button brings it back in a drawer. */
export default function HelpTocDrawer() {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Box sx={{ display: { xs: "block", lg: "none" }, mb: 2 }}>
      <Button
        variant="outlined"
        size="small"
        startIcon={<ListOutlined />}
        onClick={() => setIsOpen(true)}
        sx={{ borderColor: "divider", color: "text.primary" }}
      >
        {t("help.toc.open")}
      </Button>

      <Drawer
        open={isOpen}
        onClose={() => setIsOpen(false)}
        anchor="right"
        slotProps={{
          paper: { "aria-label": t("help.onThisPage"), sx: { width: HELP_TOC_WIDTH + 32, p: 2 } },
        }}
      >
        <Box onClick={() => setIsOpen(false)}>
          <HelpTableOfContents />
        </Box>
      </Drawer>
    </Box>
  );
}
