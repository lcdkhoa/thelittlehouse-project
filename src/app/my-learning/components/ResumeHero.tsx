"use client";

import { ArrowForward } from "@mui/icons-material";
import { Box, Button, Card, CardContent, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useMemo } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { computeCourseProgress } from "@/utils/course-progress";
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
        borderRadius: "16px",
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
            fontFamily: "var(--font-mono)",
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.06em",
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
            <Typography variant="h5" sx={{ fontWeight: 700, mb: 1.5 }}>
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
          <Button
            component={Link}
            href={`/courses/${enrollment.course.slug}/learn${
              enrollment.lastLessonId ? `?lesson=${enrollment.lastLessonId}` : ""
            }`}
            variant="contained"
            endIcon={<ArrowForward />}
            sx={{ borderRadius: "10px", textTransform: "none", flexShrink: 0 }}
          >
            {t("myLearning.resume")}
          </Button>
        </Stack>
      </CardContent>
    </Card>
  );
}
