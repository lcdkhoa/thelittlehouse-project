import "server-only";

import { Box } from "@mui/material";
import { getHelpNav, getHelpSearchIndex } from "@/lib/help-content";
import HelpSidebarNav from "@/components/HelpGuide/HelpSidebarNav";
import HelpMobileNav from "@/components/HelpGuide/HelpMobileNav";
import HelpScrollTop from "@/components/HelpGuide/HelpScrollTop";
import { HELP_RAIL_WIDTH } from "@/components/HelpGuide/constants";

// The one route that does not use ModernPageContainer (D-185): /help is a
// documentation surface, not an app screen. The rail is fixed to the viewport's
// left edge and <main> offsets itself by exactly the rail's width.
export default async function HelpLayout({ children }: { children: React.ReactNode }) {
  const teacherCategories = getHelpNav("teacher");
  const studentCategories = getHelpNav("student");
  const teacherSearch = getHelpSearchIndex("teacher");
  const studentSearch = getHelpSearchIndex("student");
  const searchIndex = [...teacherSearch, ...studentSearch];

  return (
    <Box sx={{ bgcolor: "#ffffff", minHeight: "100vh" }}>
      <HelpSidebarNav
        teacherCategories={teacherCategories}
        studentCategories={studentCategories}
        searchIndex={searchIndex}
      />
      <Box
        component="main"
        sx={{
          ml: { xs: 0, md: `${HELP_RAIL_WIDTH}px` },
          px: { xs: 2.5, md: 6 },
          py: { xs: 3, md: 5 },
          bgcolor: "#ffffff",
          minHeight: "100vh",
        }}
      >
        <HelpMobileNav
          teacherCategories={teacherCategories}
          studentCategories={studentCategories}
          searchIndex={searchIndex}
        />
        {children}
      </Box>
      <HelpScrollTop />
    </Box>
  );
}
