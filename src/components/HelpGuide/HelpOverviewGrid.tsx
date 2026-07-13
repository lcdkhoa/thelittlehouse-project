import { Box } from "@mui/material";
import HelpGroupCard from "./HelpGroupCard";
import type { HelpGroupMeta } from "@/lib/help-content";
import type { Locale } from "@/i18n/config";
import type { Translator } from "@/i18n";

interface HelpOverviewGridProps {
  groups: HelpGroupMeta[];
  locale: Locale;
  t: Translator;
}

export default function HelpOverviewGrid({ groups, locale, t }: HelpOverviewGridProps) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "1fr 1fr 1fr" }, gap: 2.5 }}>
      {groups.map((group) => (
        <HelpGroupCard key={group.slug} group={group} locale={locale} t={t} />
      ))}
    </Box>
  );
}
