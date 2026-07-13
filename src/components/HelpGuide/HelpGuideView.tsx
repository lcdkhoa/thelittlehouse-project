"use client";

import { Box, Stack } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { HELP_GUIDE } from "@/configs/help-guide";
import HelpSidebarNav from "./HelpSidebarNav";
import HelpMobileNav from "./HelpMobileNav";
import HelpGroupSection from "./HelpGroupSection";

// Only this component calls useTranslation(); every child below receives the
// resolved `t` as a prop, which keeps them plain, presentational, and
// testable with a trivial stub translator (no LocaleProvider required).
export default function HelpGuideView() {
  const { t } = useTranslation();

  return (
    <Box>
      <HelpMobileNav groups={HELP_GUIDE} t={t} />
      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 4 }}>
        <HelpSidebarNav groups={HELP_GUIDE} t={t} />
        <Stack sx={{ minWidth: 0, flex: 1, gap: 5 }}>
          {HELP_GUIDE.map((group) => (
            <HelpGroupSection key={group.id} group={group} t={t} />
          ))}
        </Stack>
      </Stack>
    </Box>
  );
}
