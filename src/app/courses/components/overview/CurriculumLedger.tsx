"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernChip from "@/components/ModernChip";
import { useTranslation } from "@/contexts/LocaleContext";
import type { OverviewModule } from "./types";

export default function CurriculumLedger({ modules }: { modules: OverviewModule[] }) {
  const { t } = useTranslation();

  if (modules.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("courses.overview.contentEmpty")}
      </Typography>
    );
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column" }}>
      {modules.map((module, i) => {
        const minutes = module.lessons.reduce((sum, l) => sum + (l.estimatedMinutes ?? 0), 0);
        const hasQuiz = module.lessons.some((l) => l.type === "QUIZ");
        const hasAssignment = module.lessons.some((l) => l.type === "ASSIGNMENT");

        return (
          <Box
            key={module.id}
            sx={{
              display: "flex",
              alignItems: "flex-start",
              gap: { xs: 2, sm: 3 },
              py: 2,
              borderBottom: "1px solid",
              borderColor: "divider",
              "&:first-of-type": { borderTop: "1px solid", borderTopColor: "divider" },
            }}
          >
            {/* Lề: số chương */}
            <Box sx={{ width: { xs: 72, sm: 90 }, flexShrink: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 700, color: "text.primary" }}>
                {t("courses.overview.chapterNo", { n: i + 1 })}
              </Typography>
            </Box>

            {/* Nội dung chương */}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack
                direction="row"
                sx={{
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 1.5,
                  flexWrap: "wrap",
                }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
                    {module.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t("courses.index.lessonsCount", { n: module.lessons.length })}
                    {minutes > 0 ? ` · ${t("courses.player.minutes", { n: minutes })}` : ""}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={1} sx={{ flexShrink: 0, alignItems: "center" }}>
                  {hasQuiz && (
                    <ModernChip
                      tone="neutral"
                      size="small"
                      label={t("courses.overview.hasQuizBadge")}
                    />
                  )}
                  {hasAssignment && (
                    <ModernChip
                      tone="neutral"
                      size="small"
                      label={t("courses.overview.hasAssignmentBadge")}
                    />
                  )}
                </Stack>
              </Stack>
              {module.summary && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  {module.summary}
                </Typography>
              )}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}
