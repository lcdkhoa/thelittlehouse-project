"use client";

import { Box, Card, CardContent, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useMemo } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { computeCourseProgress } from "@/utils/course-progress";
import ModernButton from "@/components/ModernButton";
import { radius } from "@/styles/brand.config";
import type { SerializedEnrollment } from "../data";

/** "Continue learning" hero — the most recently touched in-progress course.
 *  Renders nothing when there's nothing to resume. */
export default function ResumeHero({
  enrollment,
  completedLessonIds,
}: {
  enrollment: SerializedEnrollment | null;
  completedLessonIds: string[];
}) {
  const { t } = useTranslation();
  const completedSet = useMemo(() => new Set(completedLessonIds), [completedLessonIds]);

  if (!enrollment) return null;
  const progress = computeCourseProgress(enrollment.course.modules, completedSet);

  return (
    <Card
      elevation={1}
      sx={{
        mb: 4,
        borderRadius: `${radius.md}px`,
        border: "1px solid",
        borderColor: "divider",
        overflow: "hidden",
      }}
    >
      <CardContent sx={{ p: 3 }}>
        <Typography
          variant="caption"
          color="primary.main"
          sx={{
            display: "block",
            mb: 1,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            fontSize: "0.625rem",
          }}
        >
          {t("myLearning.continueLearning")}
        </Typography>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          sx={{ alignItems: { sm: "center" }, gap: 2 }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography
              variant="h5"
              sx={{ fontFamily: "var(--font-display)", fontWeight: 700, mb: 1.5 }}
            >
              {enrollment.course.title}
            </Typography>
            <Stack direction="row" sx={{ justifyContent: "space-between", mb: 0.5 }}>
              <Typography variant="caption" color="text.secondary">
                {t("courses.player.progressCount", {
                  completed: progress.completed,
                  total: progress.total,
                })}
              </Typography>
              <Typography variant="caption" color="primary.main" sx={{ fontWeight: 700 }}>
                {progress.percent}%
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={progress.percent}
              sx={{ height: 6, borderRadius: 3 }}
            />
          </Box>
          <ModernButton
            component={Link}
            href={`/courses/${enrollment.course.slug}/learn${
              enrollment.lastLessonId ? `?lesson=${enrollment.lastLessonId}` : ""
            }`}
            withArrow
            sx={{ flexShrink: 0 }}
          >
            {t("myLearning.resume")}
          </ModernButton>
        </Stack>
      </CardContent>
    </Card>
  );
}
