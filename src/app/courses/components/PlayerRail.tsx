"use client";

import {
  ArrowBack,
  CheckCircle,
  ForumOutlined,
  LockOutlined,
  MenuBookOutlined,
  PlayCircleOutlined,
  QuizOutlined,
  RadioButtonUnchecked,
} from "@mui/icons-material";
import { Box, Chip, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useTranslation } from "@/contexts/LocaleContext";
import type { PlayerModule } from "@/utils/get-course-player";

const TYPE_ICON: Record<string, typeof MenuBookOutlined> = {
  READING: MenuBookOutlined,
  VIDEO: PlayCircleOutlined,
  QUIZ: QuizOutlined,
  DISCUSSION: ForumOutlined,
};

/** Left rail: module tree with per-lesson status + lock state (Coursera-style). */
export default function PlayerRail({
  modules,
  currentLessonId,
  courseSlug,
  courseTitle,
  preview = false,
}: {
  modules: PlayerModule[];
  currentLessonId: string | null;
  courseSlug: string;
  courseTitle: string;
  preview?: boolean;
}) {
  const { t } = useTranslation();
  // Preserve preview mode when navigating between lessons so the visit isn't
  // tracked as real progress.
  const previewSuffix = preview ? "&preview=1" : "";
  return (
    <Box
      component="nav"
      sx={{
        width: { xs: "100%", md: 320 },
        flexShrink: 0,
        borderRight: { md: "1px solid" },
        borderColor: { md: "divider" },
        bgcolor: "background.paper",
        overflowY: "auto",
        py: 2,
      }}
    >
      <Box
        component={Link}
        href="/courses"
        sx={{
          display: "inline-flex",
          alignItems: "center",
          gap: 0.75,
          px: 2.5,
          pb: 1,
          color: "text.secondary",
          textDecoration: "none",
          "&:hover": { color: "primary.main" },
        }}
      >
        <ArrowBack sx={{ fontSize: 18 }} />
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {t("courses.player.backToCourses")}
        </Typography>
      </Box>

      <Typography variant="h5" sx={{ px: 2.5, pb: 1.5 }}>
        {courseTitle}
      </Typography>

      {modules.map((mod, i) => (
        <Box key={mod.id} sx={{ mb: 1 }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, px: 2.5, py: 1 }}>
            <Typography variant="caption" sx={{ color: "text.secondary", flex: 1 }}>
              {mod.title}
            </Typography>
            {mod.lock.locked ? (
              <LockOutlined sx={{ fontSize: 16, color: "text.secondary" }} />
            ) : null}
          </Stack>

          <Stack>
            {mod.groups.map((group, gi) => (
              <Box key={group.id ?? `ungrouped-${gi}`}>
                {/* Sub-module heading (Coursera-style). Ungrouped lessons have none. */}
                {group.title ? (
                  <Typography
                    variant="caption"
                    sx={{
                      display: "block",
                      px: 2.5,
                      pt: 1.5,
                      pb: 0.5,
                      fontWeight: 700,
                      color: "text.secondary",
                    }}
                  >
                    {group.title}
                  </Typography>
                ) : null}
                {group.lessons.map((lesson) => {
                  const TypeIcon = TYPE_ICON[lesson.type] ?? MenuBookOutlined;
                  const active = lesson.id === currentLessonId;
                  const done = lesson.status === "COMPLETED";
                  return (
                    <Box
                      key={lesson.id}
                      component={Link}
                      href={`/courses/${courseSlug}?lesson=${lesson.id}${previewSuffix}`}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 1.25,
                        px: 2.5,
                        py: 1.25,
                        textDecoration: "none",
                        color: "text.primary",
                        borderLeft: "3px solid",
                        borderColor: active ? "primary.main" : "transparent",
                        bgcolor: active ? "action.selected" : "transparent",
                        "&:hover": { bgcolor: "action.hover" },
                      }}
                    >
                      {mod.lock.locked ? (
                        <LockOutlined sx={{ fontSize: 18, color: "text.disabled" }} />
                      ) : done ? (
                        <CheckCircle sx={{ fontSize: 18, color: "success.main" }} />
                      ) : (
                        <RadioButtonUnchecked sx={{ fontSize: 18, color: "text.disabled" }} />
                      )}
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography
                          variant="body2"
                          sx={{ fontWeight: active ? 600 : 400, lineHeight: 1.3 }}
                        >
                          {lesson.optional ? `${t("courses.player.optionalPrefix")} ` : ""}
                          {lesson.title}
                        </Typography>
                        <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mt: 0.25 }}>
                          <TypeIcon sx={{ fontSize: 13, color: "text.secondary" }} />
                          <Typography variant="caption" sx={{ color: "text.secondary" }}>
                            {labelForType(lesson.type, t)}
                            {lesson.estimatedMinutes
                              ? ` · ${t("courses.player.minutes", { n: lesson.estimatedMinutes })}`
                              : ""}
                          </Typography>
                        </Stack>
                      </Box>
                    </Box>
                  );
                })}
                {/* Divider between groups, matching the Coursera section breaks. */}
                {gi < mod.groups.length - 1 ? (
                  <Box sx={{ borderBottom: "1px solid", borderColor: "divider", mx: 2.5, my: 1 }} />
                ) : null}
              </Box>
            ))}
            {mod.groups.length === 0 ? (
              <Typography variant="caption" sx={{ px: 2.5, py: 1, color: "text.disabled" }}>
                {t("courses.player.noLessons")}
              </Typography>
            ) : null}
          </Stack>
          {i < modules.length - 1 ? (
            <Box sx={{ borderBottom: "1px solid", borderColor: "divider", mx: 2.5, mt: 1 }} />
          ) : null}
        </Box>
      ))}

      {modules.length === 0 ? (
        <Chip label={t("courses.player.noContent")} sx={{ mx: 2.5 }} />
      ) : null}
    </Box>
  );
}

function labelForType(type: string, t: (key: string) => string): string {
  switch (type) {
    case "VIDEO":
      return t("courses.player.type.video");
    case "QUIZ":
      return t("courses.player.type.quiz");
    case "DISCUSSION":
      return t("courses.player.type.discussion");
    default:
      return t("courses.player.type.reading");
  }
}
