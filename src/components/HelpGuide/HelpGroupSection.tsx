import { Box, Stack, Typography } from "@mui/material";
import HelpTopicCard from "./HelpTopicCard";
import HelpStubGroupCard from "./HelpStubGroupCard";
import { GROUP_ICONS } from "./groupIcons";
import type { HelpGroup } from "@/configs/help-guide";
import type { Translator } from "@/i18n";

interface HelpGroupSectionProps {
  group: HelpGroup;
  t: Translator;
}

export default function HelpGroupSection({ group, t }: HelpGroupSectionProps) {
  const detailed = group.topics.filter((topic) => (topic.steps?.length ?? 0) > 0);
  const stubs = group.topics.filter((topic) => (topic.steps?.length ?? 0) === 0);
  const Icon = GROUP_ICONS[group.id];

  return (
    <Box component="section" id={group.id} sx={{ scrollMarginTop: 88 }}>
      <Stack direction="row" sx={{ alignItems: "flex-start", gap: 1.5, mb: 2.25 }}>
        <Box
          sx={{
            width: 38,
            height: 38,
            borderRadius: 1.5,
            bgcolor: "primary.light",
            color: "primary.dark",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          {Icon ? <Icon sx={{ fontSize: 20 }} /> : null}
        </Box>
        <Box>
          <Typography variant="h5" sx={{ fontFamily: "var(--font-display)", fontWeight: 800 }}>
            {t(group.titleKey)}
          </Typography>
          <Typography sx={{ fontSize: 13.5, color: "text.secondary" }}>{t(group.descKey)}</Typography>
        </Box>
      </Stack>

      <Stack sx={{ gap: 2 }}>
        {detailed.map((topic) => (
          <HelpTopicCard key={topic.id} topic={topic} t={t} />
        ))}
        <HelpStubGroupCard topics={stubs} t={t} />
      </Stack>
    </Box>
  );
}
