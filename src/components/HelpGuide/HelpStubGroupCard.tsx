import { Box, Chip, Stack, Typography } from "@mui/material";
import type { HelpTopic } from "@/configs/help-guide";
import type { Translator } from "@/i18n";

interface HelpStubGroupCardProps {
  topics: HelpTopic[];
  t: Translator;
}

export default function HelpStubGroupCard({ topics, t }: HelpStubGroupCardProps) {
  if (topics.length === 0) return null;

  return (
    <Box
      sx={{
        bgcolor: "background.body",
        border: "1px dashed",
        borderColor: "divider",
        borderRadius: 2.25,
        p: { xs: 2, md: 2.5 },
      }}
    >
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mb: 1.25 }}>
        {topics.map((topic) => (
          <Chip
            key={topic.id}
            size="small"
            label={t(topic.titleKey)}
            sx={{ bgcolor: "background.paper", border: "1px solid", borderColor: "divider" }}
          />
        ))}
      </Stack>
      <Typography sx={{ fontSize: 12, color: "text.secondary", fontStyle: "italic" }}>
        {t("help.stubNote")}
      </Typography>
    </Box>
  );
}
