"use client";

import { useState } from "react";
import { Box, Button, Drawer } from "@mui/material";
import { BookOpenIcon } from "@/components/icons";
import HelpNavList from "./HelpNavList";
import { HELP_RAIL_WIDTH } from "./constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { useAuth } from "@/contexts/AuthContext";
import type { HelpNavCategory, HelpSearchEntry } from "@/lib/help-content";

interface HelpMobileNavProps {
  teacherCategories: HelpNavCategory[];
  studentCategories?: HelpNavCategory[];
  searchIndex: HelpSearchEntry[];
}

/** Below `md`, the rail collapses into this drawer — same `HelpNavList` inside. */
export default function HelpMobileNav({
  teacherCategories,
  studentCategories = [],
  searchIndex,
}: HelpMobileNavProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);

  const isStudent = user?.role === "student" && studentCategories.length > 0;
  const categories = isStudent ? studentCategories : teacherCategories;

  return (
    <Box sx={{ display: { xs: "block", md: "none" }, mb: 2.5 }}>
      <Button
        variant="outlined"
        size="small"
        startIcon={<BookOpenIcon />}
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
            sx: { width: HELP_RAIL_WIDTH, px: 1.5, py: 2.5, bgcolor: "#ffffff" },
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
