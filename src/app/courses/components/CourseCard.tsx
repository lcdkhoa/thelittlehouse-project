"use client";

import {
  Avatar,
  Box,
  Card,
  CardContent,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import Link from "next/link";
import React from "react";
import ModernChip from "@/components/ModernChip";
import ModernFavoriteButton from "@/components/ModernFavoriteButton";
import { BookOpenIcon, BookIcon, StackIcon, ClockIcon, CheckCircleIcon } from "@/components/icons";
import { COURSE_ACCENTS, isCourseAccentKey } from "@/configs/course-accents";
import { useTranslation, useLocale } from "@/contexts/LocaleContext";
import { cssPosition } from "@/utils/css-safe";
import { cssUrl } from "@/utils/css-url";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";

/**
 * Thẻ khoá học — MỘT thẻ duy nhất cho mọi bề mặt catalog: lưới phẳng và rãnh
 * ngang ở `/courses`, lưới ở trang môn và trang cấp học.
 *
 * Tách ra khỏi `CoursesIndexClient` (2026-08-09) vì hai route duyệt mới cần đúng
 * thẻ này; để nguyên trong đó thì hoặc phải import cả trang, hoặc phải chép một
 * bản gần-giống — thứ CLAUDE.md cấm.
 */

export interface ClientModule {
  id: string;
  lessons: {
    id: string;
    optional: boolean;
    estimatedMinutes?: number | null;
  }[];
}

export interface ClientCourseOwner {
  name: string;
  image: string | null;
}

export interface ClientEnrollment {
  id: string;
  enrolledAt: string;
  lastLessonId: string | null;
}

/** A course's resolved subject category (relation), or null if uncategorized. */
export interface ClientCourseCategory {
  slug: string;
  name: LocalizedString;
}

export interface ClientCourse {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImage: string | null;
  coverPosition: string | null;
  category: ClientCourseCategory | null;
  level: string;
  tags: string[];
  accentKey?: string | null;
  visibility: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  owner: ClientCourseOwner | null;
  modules: ClientModule[];
  enrollments?: ClientEnrollment[];
}

export interface CourseCardProps {
  course: ClientCourse;
  progress: { total: number; completed: number; percent: number };
  levelLabel: (lvl: string) => string;
  favorited?: boolean;
  canFavorite?: boolean;
}

/** One course tile — shared by the flat grid and the horizontal group rails. */
export default function CourseCard({
  course,
  progress,
  levelLabel,
  favorited = false,
  canFavorite = false,
}: CourseCardProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const enrollment = course.enrollments?.[0];
  const totalMinutes = course.modules.reduce(
    (total, m) => total + m.lessons.reduce((sum, l) => sum + (l.estimatedMinutes || 0), 0),
    0,
  );

  // Resolved once: it's both the chip label and the tooltip that recovers the
  // full name when the chip truncates.
  const categoryName = course.category ? resolveLocale(course.category.name, locale) : "";

  // Every course carries a status chip, public included. The two exceptional
  // states get a color; "public" is the unremarkable one and takes the neutral
  // tone, so a catalog of public courses stays quiet and a draft still jumps
  // out at the teacher scanning for it.
  const visChip =
    course.visibility === "DRAFT"
      ? { tone: "warning" as const, label: t("courses.visibility.draft") }
      : course.visibility === "PRIVATE"
        ? { tone: "info" as const, label: t("courses.visibility.private") }
        : { tone: "neutral" as const, label: t("courses.visibility.public") };

  // MOI_CAP ("all levels") says nothing worth a chip.
  const showLevel = Boolean(course.level) && course.level !== "MOI_CAP";

  // Teacher-chosen course accent (customize_appearance): a slim top trim so
  // the course carries its color from the catalog into the player.
  const accent = isCourseAccentKey(course.accentKey) ? COURSE_ACCENTS[course.accentKey] : null;

  // Author-supplied cover: quoted and validated before it reaches CSS (D-460 H2).
  const cover = cssUrl(course.coverImage);

  return (
    <Link
      href={`/courses/${course.slug}`}
      style={{
        textDecoration: "none",
        color: "inherit",
        height: "100%",
        display: "block",
      }}
    >
      <Card
        elevation={1}
        style={accent ? ({ "--card-accent": accent.main } as React.CSSProperties) : undefined}
        sx={{
          borderRadius: "var(--lh-radius-md)",
          overflow: "hidden",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          border: "1px solid",
          borderColor: "divider",
          borderTop: accent ? "3px solid var(--card-accent)" : undefined,
          bgcolor: "background.paper",
          transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
          "&:hover": {
            boxShadow: 8,
            transform: "translateY(-4px)",
            borderColor: accent ? "var(--card-accent)" : "primary.main",
            "& .course-cover-image": {
              transform: "scale(1.05)",
            },
          },
        }}
      >
        {/* Cover image container */}
        <Box sx={{ overflow: "hidden", position: "relative", aspectRatio: "16/9" }}>
          {cover ? (
            <Box
              className="course-cover-image"
              sx={{
                width: "100%",
                height: "100%",
                backgroundImage: cover,
                backgroundSize: "cover",
                backgroundPosition: cssPosition(course.coverPosition) ?? "center",
                transition: "transform 0.5s ease",
              }}
            />
          ) : (
            <Box
              className="course-cover-image"
              sx={{
                width: "100%",
                height: "100%",
                background: "var(--lh-media-gradient)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "primary.main",
                transition: "transform 0.5s ease",
              }}
            >
              <BookOpenIcon size={44} sx={{ opacity: 0.5 }} />
            </Box>
          )}

          {/* The cover carries two overlay tracks, top and bottom, built the
              same way: a shrinkable descriptor on the left, a fixed-width item
              pinned right by `ml:auto` + `flexShrink:0`. Letting flex do the
              arithmetic — rather than reserving a guessed pixel gutter — is
              what keeps the left item from running over the right one at every
              card width (rails are 240/280/320) and in every combination.
              Chips are data, the round button is the action; the shapes say
              which is which, so the two never share a corner.

              Box + gap rather than Stack + spacing on purpose: Stack defaults
              to useFlexGap:false, which implements spacing by writing
              margin-left onto every child through a higher-specificity
              selector (`createStack.js` — "relies on each child to give up
              control of the margin"). That silently overwrites the `ml: auto`
              these tracks depend on, leaving the right-hand member merely
              adjacent to its neighbour instead of pinned to the edge. */}
          <Box
            sx={{
              position: "absolute",
              top: 8,
              left: 12,
              right: 8,
              display: "flex",
              gap: 1,
              alignItems: "center",
            }}
          >
            {course.category && (
              <Tooltip title={categoryName}>
                {/* Span slot because ModernChip doesn't forward a ref (same
                    wrapper pattern as CoTeachersManager/QuizEditor). Both
                    minWidth:0 are load-bearing and neither substitutes for the
                    other: the slot's lets it shrink inside the row, the chip's
                    lets it shrink inside the slot. Without the second one the
                    chip is a flex item with min-width:auto — the content size —
                    and min-width beats max-width, so MUI's own maxWidth:100% on
                    the Chip root would never bite and the chip would spill over
                    the status badge. */}
                <Box component="span" sx={{ display: "flex", minWidth: 0 }}>
                  <ModernChip
                    tone="brand"
                    label={categoryName}
                    sx={{ fontSize: "var(--lh-text-xs)", minWidth: 0 }}
                  />
                </Box>
              </Tooltip>
            )}
            <ModernChip
              tone={visChip.tone}
              label={visChip.label}
              // A tone's own 14–16%-opacity wash is built for a white card, not
              // for a cover photo — over a busy image the artwork reads straight
              // through it. Solid surface instead; the tone still supplies the
              // (ramp-700) text color, so straw vs lake still tells draft from
              // private at a glance.
              sx={{
                ml: "auto",
                flexShrink: 0,
                fontSize: "var(--lh-text-xs)",
                bgcolor: "var(--lh-card-glass)",
                boxShadow: 1,
              }}
            />
          </Box>

          {(showLevel || canFavorite) && (
            <Box
              sx={{
                position: "absolute",
                bottom: 8,
                left: 12,
                right: 8,
                display: "flex",
                gap: 1,
                alignItems: "center",
              }}
            >
              {showLevel && (
                <ModernChip
                  tone="neutral"
                  label={levelLabel(course.level)}
                  // Reads as a caption to the title just below it. `boxShadow`
                  // replaces a `backdropFilter: blur(4px)` that never did
                  // anything: --lh-card-glass is solid #FFFFFF (semantic.ts
                  // calls it "Solid card surface"), so there was nothing behind
                  // the chip to blur — a white chip over a bright cover needs a
                  // real edge instead.
                  sx={{
                    minWidth: 0,
                    fontSize: "var(--lh-text-xs)",
                    bgcolor: "var(--lh-card-glass)",
                    color: "text.primary",
                    boxShadow: 1,
                  }}
                />
              )}
              {canFavorite && (
                <Box sx={{ ml: "auto", flexShrink: 0, display: "flex" }}>
                  <ModernFavoriteButton
                    courseId={course.id}
                    initialFavorited={favorited}
                    sx={{
                      bgcolor: "rgba(0,0,0,0.35)",
                      color: "common.white",
                      backdropFilter: "blur(4px)",
                      "&:hover": { bgcolor: "rgba(0,0,0,0.5)" },
                    }}
                  />
                </Box>
              )}
            </Box>
          )}
        </Box>

        <CardContent sx={{ p: 2.5, flexGrow: 1, display: "flex", flexDirection: "column" }}>
          {/* Course Title */}
          <Typography
            variant="h5"
            sx={{
              mb: 1,
              fontSize: "1.1rem",
              fontWeight: 700,
              lineHeight: 1.4,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              height: "3.08rem", // strict line height for grid alignment
            }}
          >
            {course.title}
          </Typography>

          {/* Course Excerpt */}
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              mb: 1.5,
              fontSize: "0.85rem",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              height: "2.6rem", // strict line height for grid alignment
            }}
          >
            {course.excerpt}
          </Typography>

          {/* Instructor */}
          {course.owner && (
            <Stack
              direction="row"
              spacing={0.75}
              sx={{ alignItems: "center", mb: 1.5, minWidth: 0 }}
            >
              <Avatar
                src={course.owner.image ?? undefined}
                sx={{ width: 20, height: 20, fontSize: "0.65rem" }}
              >
                {course.owner.name?.trim().charAt(0).toUpperCase()}
              </Avatar>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{
                  fontWeight: 600,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {course.owner.name}
              </Typography>
            </Stack>
          )}

          <Box sx={{ mt: "auto" }}>
            {/* Modules/Lessons count & Instructor */}
            <Stack
              direction="row"
              sx={{
                mb: enrollment ? 2 : 0,
                pt: 1.5,
                borderTop: "1px solid",
                borderColor: "var(--lh-hairline)",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                <Stack
                  direction="row"
                  spacing={0.5}
                  sx={{ alignItems: "center", color: "text.secondary" }}
                >
                  <StackIcon size={16} />
                  <Typography variant="caption">
                    {t("courses.index.modulesCount", { n: course.modules.length })}
                  </Typography>
                </Stack>
                <Stack
                  direction="row"
                  spacing={0.5}
                  sx={{ alignItems: "center", color: "text.secondary" }}
                >
                  <BookIcon size={16} />
                  <Typography variant="caption">
                    {t("courses.index.lessonsCount", { n: progress.total })}
                  </Typography>
                </Stack>
              </Stack>

              <Stack
                direction="row"
                spacing={0.5}
                sx={{ alignItems: "center", color: "text.secondary" }}
              >
                <ClockIcon size={16} />
                <Typography variant="caption">
                  {t("courses.player.minutes", { n: totalMinutes })}
                </Typography>
              </Stack>
            </Stack>

            {/* Progress Bar (Enrolled States) */}
            {enrollment && (
              <Box
                sx={{
                  pt: 1.5,
                  borderTop: "1px solid",
                  borderColor: "var(--lh-hairline)",
                }}
              >
                {progress.percent === 100 ? (
                  <Stack
                    direction="row"
                    spacing={0.75}
                    sx={{ alignItems: "center", color: "success.main" }}
                  >
                    <CheckCircleIcon size={16} />
                    <Typography variant="caption" sx={{ fontWeight: 700 }}>
                      {t("courses.index.completed")}
                    </Typography>
                  </Stack>
                ) : (
                  <Stack sx={{ width: "100%" }}>
                    <Stack direction="row" sx={{ mb: 0.5, justifyContent: "space-between" }}>
                      <Typography variant="caption" color="primary.main" sx={{ fontWeight: 600 }}>
                        {t("courses.index.enrolled")}
                      </Typography>
                      <Typography variant="caption" color="primary.main" sx={{ fontWeight: 700 }}>
                        {progress.percent}%
                      </Typography>
                    </Stack>
                    <LinearProgress
                      variant="determinate"
                      value={progress.percent}
                      sx={{
                        height: 4,
                        borderRadius: 2,
                        bgcolor: "var(--lh-track)",
                      }}
                    />
                  </Stack>
                )}
              </Box>
            )}
          </Box>
        </CardContent>
      </Card>
    </Link>
  );
}
