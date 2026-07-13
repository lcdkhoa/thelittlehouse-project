import "server-only";

import { Box, Stack } from "@mui/material";
import { getAllGroups } from "@/lib/help-content";
import PageContainer from "@/components/PageContainer";
import HelpSidebarNav from "@/components/HelpGuide/HelpSidebarNav";
import HelpMobileNav from "@/components/HelpGuide/HelpMobileNav";

export default async function HelpLayout({ children }: { children: React.ReactNode }) {
  const groups = getAllGroups();

  return (
    <PageContainer tier="wide">
      <HelpMobileNav groups={groups} />
      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 4 }}>
        <HelpSidebarNav groups={groups} />
        <Box sx={{ minWidth: 0, flex: 1 }}>{children}</Box>
      </Stack>
    </PageContainer>
  );
}
