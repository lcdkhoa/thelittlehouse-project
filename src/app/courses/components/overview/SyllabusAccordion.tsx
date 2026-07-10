"use client";

import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Stack,
  Typography,
} from "@mui/material";
import { ChevronIcon } from "@/components/icons";
import LessonTypeIcon, { LESSON_TYPE_META, type LessonType } from "@/components/LessonTypeIcon";
import ModernChip from "@/components/ModernChip";
import NumberBadge from "@/components/NumberBadge";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import type { OverviewLesson, OverviewModule } from "./types";

/**
 * "Nội dung" tab (D-147): the course structure as a metadata-only syllabus —
 * numbered module accordions with lesson titles, types, and durations. Nothing
 * links into the player and no lesson bodies/videoUrls exist in the payload.
 * Lesson icons reuse the shared `LessonTypeIcon` (D-169), so a type's identity
 * matches the teacher editor + player rail.
 */
export default function SyllabusAccordion({ modules }: { modules: OverviewModule[] }) {
  const { t } = useTranslation();

  const lessonRow = (lesson: OverviewLesson) => {
    const type = (lesson.type in LESSON_TYPE_META ? lesson.type : "READING") as LessonType;
    return (
      <Stack
        key={lesson.id}
        direction="row"
        spacing={1.5}
        sx={{ alignItems: "center", py: 1, px: 0.5 }}
      >
        <LessonTypeIcon type={type} size={20} tile={false} />
        <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }}>
          {lesson.title}
        </Typography>
        {lesson.optional ? (
          <ModernChip
            tone="neutral"
            label={t("courses.overview.optionalBadge")}
            sx={{ fontSize: "0.7rem" }}
          />
        ) : null}
        {lesson.estimatedMinutes ? (
          <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
            {t("courses.player.minutes", { n: lesson.estimatedMinutes })}
          </Typography>
        ) : null}
      </Stack>
    );
  };

  if (modules.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("courses.overview.contentEmpty")}
      </Typography>
    );
  }

  return (
    <Box>
      {modules.map((module, i) => {
        const minutes = module.lessons.reduce((sum, l) => sum + (l.estimatedMinutes ?? 0), 0);
        const ungrouped = module.lessons.filter((l) => l.sectionId == null);
        return (
          <Accordion
            key={module.id}
            defaultExpanded={i === 0}
            disableGutters
            elevation={0}
            sx={{
              border: "1px solid",
              borderColor: "divider",
              borderRadius: `${tokens.radius.md}px !important`,
              mb: 1.5,
              "&:before": { display: "none" },
            }}
          >
            <AccordionSummary expandIcon={<ChevronIcon size={20} />} sx={{ px: 2.5 }}>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", pr: 2 }}>
                <NumberBadge n={i + 1} />
                <Box>
                  <Typography variant="h6" sx={{ fontSize: "1rem" }}>
                    {module.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {t("courses.index.lessonsCount", { n: module.lessons.length })}
                    {minutes > 0 ? ` · ${t("courses.player.minutes", { n: minutes })}` : ""}
                  </Typography>
                </Box>
              </Stack>
            </AccordionSummary>
            <AccordionDetails sx={{ px: 2.5, pt: 0 }}>
              {module.summary ? (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                  {module.summary}
                </Typography>
              ) : null}
              {ungrouped.map(lessonRow)}
              {module.sections.map((section) => {
                const sectionLessons = module.lessons.filter((l) => l.sectionId === section.id);
                if (sectionLessons.length === 0) return null;
                return (
                  <Box key={section.id} sx={{ mt: 1 }}>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 700,
                        color: "text.secondary",
                        textTransform: "uppercase",
                        letterSpacing: 0.4,
                      }}
                    >
                      {section.title}
                    </Typography>
                    {sectionLessons.map(lessonRow)}
                  </Box>
                );
              })}
            </AccordionDetails>
          </Accordion>
        );
      })}
    </Box>
  );
}
