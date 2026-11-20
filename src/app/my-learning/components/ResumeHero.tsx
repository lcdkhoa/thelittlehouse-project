"use client";

import { Box, Card, CardContent, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useMemo } from "react";
import ModernButton from "@/components/ModernButton";
import { BookOpenIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { computeCourseProgress } from "@/utils/course-progress";
import { cssUrl } from "@/utils/css-url";
import type { SerializedEnrollment } from "../data";

export interface ResumeHeroProps {
  enrollment: SerializedEnrollment | null;
  completedLessonIds: string[];
}

export default function ResumeHero({ enrollment, completedLessonIds }: ResumeHeroProps) {
  const { t } = useTranslation();
  const completedSet = useMemo(() => new Set(completedLessonIds), [completedLessonIds]);

  if (!enrollment) {
    return (
      <Card
        elevation={0}
        sx={{
          mb: 4,
          p: 3,
          borderRadius: "var(--lh-radius-md)",
          border: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Stack spacing={2} sx={{ alignItems: "flex-start" }}>
          <Box>
            <Typography
              variant="subtitle1"
              sx={{ fontWeight: 700, color: "text.primary", mb: 0.5 }}
            >
              {t("myLearning.today.resumeCourseEmpty")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("myLearning.emptyInProgress")}
            </Typography>
          </Box>
          <ModernButton component={Link} href="/courses" buttonVariant="primary" withArrow>
            {t("myLearning.today.resumeExplore")}
          </ModernButton>
        </Stack>
      </Card>
    );
  }

  const cover = cssUrl(enrollment.course.coverImage);
  const progress = computeCourseProgress(enrollment.course.modules, completedSet);

  // Tìm tên bài học hiện tại để tiếp tục
  const allLessons = enrollment.course.modules.flatMap((m) => m.lessons);
  const currentLesson =
    allLessons.find((l) => l.id === enrollment.lastLessonId) ??
    allLessons.find((l) => !completedSet.has(l.id)) ??
    allLessons[0];

  const resumeHref = `/courses/${enrollment.course.slug}/learn${
    enrollment.lastLessonId ? `?lesson=${enrollment.lastLessonId}` : ""
  }`;

  return (
    <Card
      elevation={0}
      sx={{
        mb: 4,
        borderRadius: "var(--lh-radius-md)",
        border: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        overflow: "hidden",
      }}
    >
      <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={{ xs: 2, sm: 3 }}
          sx={{ alignItems: { sm: "center" } }}
        >
          {/* ── Bìa khoá học hoặc khung môn học ── */}
          <Box
            sx={{
              flex: { xs: "none", sm: "0 0 148px" },
              height: { xs: 120, sm: 104 },
              borderRadius: "var(--lh-radius-sm)",
              overflow: "hidden",
              bgcolor: "var(--lh-surface-raised)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              border: "1px solid",
              borderColor: "divider",
            }}
          >
            {cover ? (
              <Box
                data-testid="resume-hero-cover"
                sx={{
                  width: "100%",
                  height: "100%",
                  backgroundImage: cover,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
            ) : (
              <Stack spacing={0.5} sx={{ alignItems: "center", p: 1, textAlign: "center" }}>
                <BookOpenIcon size={24} sx={{ color: "text.secondary" }} />
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    color: "text.secondary",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    lineHeight: 1.2,
                  }}
                >
                  {enrollment.course.title}
                </Typography>
              </Stack>
            )}
          </Box>

          {/* ── Thông tin khoá, bài tiếp theo & tiến độ ── */}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
              {enrollment.course.title}
            </Typography>

            <Typography
              variant="h6"
              component="h2"
              sx={{
                fontWeight: 700,
                color: "text.primary",
                mb: 1.5,
                lineHeight: 1.3,
              }}
            >
              {currentLesson?.title ?? enrollment.course.title}
            </Typography>

            <Stack direction="row" sx={{ justifyContent: "space-between", mb: 0.75 }}>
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
              sx={{ height: 6, borderRadius: "var(--lh-radius-sm)" }}
            />
          </Box>

          {/* ── Nút Học tiếp ── */}
          <Box sx={{ flexShrink: 0, pt: { xs: 1, sm: 0 } }}>
            <ModernButton
              component={Link}
              href={resumeHref}
              buttonVariant="primary"
              size="large"
              withArrow
              sx={{ width: { xs: "100%", sm: "auto" } }}
            >
              {t("myLearning.resume")}
            </ModernButton>
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}
