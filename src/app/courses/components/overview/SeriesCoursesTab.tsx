"use client";

import { SchoolOutlined } from "@mui/icons-material";
import { Box, Card, CardContent, Chip, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import type { OverviewData, OverviewSeriesCourse } from "./types";

/**
 * "Khóa học" tab (D-147, series light): the sibling courses of this course's
 * series in seriesOrder, pre-filtered server-side to what the viewer may see.
 * The current course is highlighted and not linked; others open THEIR overview.
 */
export default function SeriesCoursesTab({
  series,
  currentCourseId,
  levelLabel,
}: {
  series: NonNullable<OverviewData["series"]>;
  currentCourseId: string;
  levelLabel: (lvl: string) => string;
}) {
  const { t } = useTranslation();

  const row = (course: OverviewSeriesCourse, index: number) => {
    const isCurrent = course.id === currentCourseId;
    const card = (
      <Card
        variant="outlined"
        sx={{
          display: "flex",
          alignItems: "stretch",
          borderRadius: `${tokens.radius.md}px`,
          overflow: "hidden",
          transition: "border-color 0.2s ease, box-shadow 0.2s ease",
          ...(isCurrent
            ? { borderColor: "primary.main", bgcolor: "action.selected" }
            : { "&:hover": { borderColor: "primary.main", boxShadow: 2 } }),
        }}
      >
        <Box
          sx={{
            width: { xs: 96, sm: 148 },
            flexShrink: 0,
            ...(course.coverImage
              ? {
                  backgroundImage: `url(${course.coverImage})`,
                  backgroundSize: "cover",
                  backgroundPosition: course.coverPosition ?? "center",
                }
              : {
                  background: "var(--lh-media-gradient)",
                  display: "grid",
                  placeItems: "center",
                  color: "primary.main",
                }),
          }}
        >
          {!course.coverImage ? <SchoolOutlined sx={{ fontSize: 32, opacity: 0.5 }} /> : null}
        </Box>
        <CardContent sx={{ py: 1.5, minWidth: 0 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
              {t("courses.overview.seriesCourseN", { n: index + 1 })}
            </Typography>
            {course.level && course.level !== "MOI_CAP" ? (
              <Chip size="small" variant="outlined" label={levelLabel(course.level)} />
            ) : null}
            {isCurrent ? (
              <Chip size="small" color="primary" label={t("courses.overview.seriesCurrent")} />
            ) : null}
          </Stack>
          <Typography variant="h6" sx={{ fontSize: "1rem", mt: 0.5 }}>
            {course.title}
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {course.excerpt}
          </Typography>
        </CardContent>
      </Card>
    );

    return isCurrent ? (
      <Box key={course.id}>{card}</Box>
    ) : (
      <Link
        key={course.id}
        href={`/courses/${course.slug}`}
        style={{ textDecoration: "none", color: "inherit", display: "block" }}
      >
        {card}
      </Link>
    );
  };

  return (
    <Box>
      <Typography variant="h6" sx={{ mb: 0.5 }}>
        {series.title}
      </Typography>
      {series.excerpt ? (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {series.excerpt}
        </Typography>
      ) : (
        <Box sx={{ mb: 2 }} />
      )}
      <Stack spacing={1.5}>{series.courses.map(row)}</Stack>
    </Box>
  );
}
