"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useTranslation } from "@/contexts/LocaleContext";

export interface SideCourseItem {
  id: string;
  slug: string;
  title: string;
  className: string | null;
  percent: number;
}

export interface SideCoursesProps {
  courses: SideCourseItem[];
}

export default function SideCourses({ courses }: SideCoursesProps) {
  const { t } = useTranslation();

  return (
    <Box component="section" sx={{ mb: 4 }}>
      <Typography
        variant="subtitle1"
        component="h2"
        sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
      >
        {t("myLearning.today.sideClassesTitle")}
      </Typography>

      {courses.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t("myLearning.today.sideClassesEmpty")}
        </Typography>
      ) : (
        <Stack spacing={0}>
          {courses.map((course) => (
            <Box
              key={course.id}
              component={Link}
              href={`/courses/${course.slug}`}
              sx={{
                display: "block",
                py: 1.5,
                borderBottom: "1px solid",
                borderColor: "divider",
                textDecoration: "none",
                color: "inherit",
                "&:last-child": { borderBottom: "none" },
                "&:hover .course-title": { color: "primary.main" },
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  gap: 1,
                }}
              >
                <Typography className="course-title" variant="body2" sx={{ fontWeight: 600 }}>
                  {course.title}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {course.percent}%
                </Typography>
              </Box>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ display: "block", mb: 0.75 }}
              >
                {course.className ?? t("myLearning.today.selfStudy")}
              </Typography>
              <LinearProgress
                variant="determinate"
                value={course.percent}
                sx={{ height: 4, borderRadius: "var(--lh-radius-sm)" }}
              />
            </Box>
          ))}
        </Stack>
      )}

      {/* ── Liên kết Khoá đã hoàn thành ── */}
      <Box sx={{ mt: 2 }}>
        <Typography
          component={Link}
          href="/my-learning/completed"
          variant="body2"
          sx={{
            fontWeight: 600,
            color: "primary.main",
            textDecoration: "none",
            "&:hover": { textDecoration: "underline" },
          }}
        >
          {t("myLearning.today.completedCoursesLink")} →
        </Typography>
      </Box>
    </Box>
  );
}
