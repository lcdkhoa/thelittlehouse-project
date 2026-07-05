"use client";

import { ArrowForward, CheckCircle, MenuBookOutlined, SchoolOutlined } from "@mui/icons-material";
import {
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  LinearProgress,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import Link from "next/link";
import { useMemo } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { computeCourseProgress } from "@/utils/course-progress";
import type { SerializedEnrollment } from "../data";

interface CourseListProps {
  enrollments: SerializedEnrollment[];
  completedLessonIds: string[];
  emptyText: string;
  ctaLabel: string;
}

/** List of enrolled-course rows (Coursera "My Learning" layout) shared by the
 *  In Progress and Completed sub-routes. */
export default function CourseList({
  enrollments,
  completedLessonIds,
  emptyText,
  ctaLabel,
}: CourseListProps) {
  const { t } = useTranslation();
  const completedSet = useMemo(() => new Set(completedLessonIds), [completedLessonIds]);

  if (enrollments.length === 0) {
    return (
      <Paper
        elevation={1}
        sx={{
          p: 3,
          borderRadius: "16px",
          border: "1px solid",
          borderColor: "divider",
          textAlign: "center",
        }}
      >
        <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", py: 4 }}>
          <SchoolOutlined sx={{ fontSize: 52, color: "text.secondary", mb: 2 }} />
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 380, mx: "auto" }}>
            {emptyText}
          </Typography>
        </Box>
      </Paper>
    );
  }

  return (
    <Stack spacing={2}>
      {enrollments.map((e) => {
        const progress = computeCourseProgress(e.course.modules, completedSet);
        const done = progress.total > 0 && progress.percent === 100;
        return (
          <Card
            key={e.course.id}
            elevation={0}
            sx={{
              borderRadius: "16px",
              border: "1px solid",
              borderColor: "divider",
              transition: "border-color 0.2s, box-shadow 0.2s",
              "&:hover": { borderColor: "primary.main", boxShadow: 2 },
            }}
          >
            <CardContent sx={{ p: 2.5 }}>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                sx={{ alignItems: { sm: "center" }, gap: 2 }}
              >
                <Avatar
                  src={e.course.coverImage ?? undefined}
                  variant="rounded"
                  sx={{ width: 64, height: 64, flexShrink: 0, borderRadius: "10px" }}
                >
                  <SchoolOutlined />
                </Avatar>

                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block", mb: 0.25 }}
                  >
                    {e.course.owner?.name || t("courses.index.title")}
                  </Typography>
                  <Typography variant="h6" sx={{ fontSize: "1rem", fontWeight: 700, mb: 1 }}>
                    {e.course.title}
                  </Typography>
                  {done ? (
                    <Stack
                      direction="row"
                      spacing={0.75}
                      sx={{ alignItems: "center", color: "success.main" }}
                    >
                      <CheckCircle sx={{ fontSize: 16 }} />
                      <Typography variant="caption" sx={{ fontWeight: 700 }}>
                        {t("courses.index.completed")}
                      </Typography>
                    </Stack>
                  ) : (
                    <Box>
                      <Stack
                        direction="row"
                        sx={{ justifyContent: "space-between", mb: 0.5, maxWidth: 360 }}
                      >
                        <Stack
                          direction="row"
                          spacing={0.5}
                          sx={{ alignItems: "center", color: "text.secondary" }}
                        >
                          <MenuBookOutlined sx={{ fontSize: 15 }} />
                          <Typography variant="caption">
                            {t("courses.player.progressCount", {
                              completed: progress.completed,
                              total: progress.total,
                            })}
                          </Typography>
                        </Stack>
                        <Typography variant="caption" color="primary.main" sx={{ fontWeight: 700 }}>
                          {progress.percent}%
                        </Typography>
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        value={progress.percent}
                        sx={{ height: 5, borderRadius: 3, maxWidth: 360 }}
                      />
                    </Box>
                  )}
                </Box>

                <Button
                  component={Link}
                  href={`/courses/${e.course.slug}/learn${
                    e.lastLessonId ? `?lesson=${e.lastLessonId}` : ""
                  }`}
                  variant={done ? "outlined" : "contained"}
                  endIcon={done ? undefined : <ArrowForward />}
                  sx={{ borderRadius: "10px", textTransform: "none", flexShrink: 0 }}
                >
                  {ctaLabel}
                </Button>
              </Stack>
            </CardContent>
          </Card>
        );
      })}
    </Stack>
  );
}
