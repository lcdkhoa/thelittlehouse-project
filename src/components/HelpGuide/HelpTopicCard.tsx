import { Box, Chip, Paper, Stack, Typography } from "@mui/material";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import HelpStepRow from "./HelpStepRow";
import type { HelpTopic } from "@/configs/help-guide";
import type { Translator } from "@/i18n";

interface HelpTopicCardProps {
  topic: HelpTopic;
  t: Translator;
}

export default function HelpTopicCard({ topic, t }: HelpTopicCardProps) {
  const steps = topic.steps ?? [];

  return (
    <Paper
      variant="outlined"
      sx={{ borderRadius: 2.25, p: { xs: 2.5, md: 3 }, borderColor: "divider" }}
    >
      <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", gap: 1.5 }}>
        <Typography sx={{ fontFamily: "var(--font-display)", fontWeight: 800, fontSize: 16.5 }}>
          {t(topic.titleKey)}
        </Typography>
        {topic.tierBadge ? (
          <Chip
            size="small"
            icon={<WorkspacePremiumOutlined sx={{ fontSize: "14px !important" }} />}
            label={t(`help.tierBadge.${topic.tierBadge}`)}
            sx={{
              bgcolor: "warning.light",
              color: "warning.dark",
              fontWeight: 800,
              fontSize: 11,
              flexShrink: 0,
            }}
          />
        ) : null}
      </Stack>

      {topic.noteKey ? (
        <Typography sx={{ fontSize: 13, color: "text.secondary", mt: 0.75, mb: 2.25 }}>
          {t(topic.noteKey)}
        </Typography>
      ) : (
        <Box sx={{ mb: 1.5 }} />
      )}

      <Stack component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>
        {steps.map((step, index) => (
          <Box key={step.id} component="li">
            <HelpStepRow step={step} index={index} t={t} />
          </Box>
        ))}
      </Stack>
    </Paper>
  );
}
