"use client";

import { Box } from "@mui/material";
import HelpNavList from "./HelpNavList";
import { HELP_RAIL_WIDTH } from "./constants";
import { HEADER_HEIGHT } from "@/components/Header/visibility";
import { useTranslation } from "@/contexts/LocaleContext";
import { useAuth } from "@/contexts/AuthContext";
import type { HelpNavCategory, HelpSearchEntry } from "@/lib/help-content";

interface HelpSidebarNavProps {
  teacherCategories: HelpNavCategory[];
  studentCategories?: HelpNavCategory[];
  searchIndex: HelpSearchEntry[];
}

export default function HelpSidebarNav({
  teacherCategories,
  studentCategories = [],
  searchIndex,
}: HelpSidebarNavProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isStudent = user?.role === "student" && studentCategories.length > 0;
  const categories = isStudent ? studentCategories : teacherCategories;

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
        bgcolor: "#ffffff",
        px: 1.5,
        py: 2.5,
        zIndex: (theme) => theme.zIndex.appBar - 1,
      }}
    >
      <HelpNavList categories={categories} searchIndex={searchIndex} />
    </Box>
  );
}
