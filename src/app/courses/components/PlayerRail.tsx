"use client";

import {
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
}: {
  modules: PlayerModule[];
  currentLessonId: string | null;
  courseSlug: string;
  courseTitle: string;
}) {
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
      <Typography variant="h5" sx={{ px: 2.5, pb: 1.5 }}>
        {courseTitle}
      </Typography>

      {modules.map((mod, i) => (
        <Box key={mod.id} sx={{ mb: 1 }}>
          <Stack
            direction="row"
            sx={{ alignItems: "center", gap: 1, px: 2.5, py: 1 }}
          >
            <Typography variant="caption" sx={{ color: "text.secondary", flex: 1 }}>
              {mod.kind === "STANDARD" ? `Mô-đun ${i + 1}` : mod.kind} · {mod.title}
            </Typography>
            {mod.lock.locked ? (
              <LockOutlined sx={{ fontSize: 16, color: "text.secondary" }} />
            ) : null}
          </Stack>

          <Stack>
            {mod.lessons.map((lesson) => {
              const TypeIcon = TYPE_ICON[lesson.type] ?? MenuBookOutlined;
              const active = lesson.id === currentLessonId;
              const done = lesson.status === "COMPLETED";
              return (
                <Box
                  key={lesson.id}
                  component={Link}
                  href={`/courses/${courseSlug}?lesson=${lesson.id}`}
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
                      {lesson.optional ? "(Tuỳ chọn) " : ""}
                      {lesson.title}
                    </Typography>
                    <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mt: 0.25 }}>
                      <TypeIcon sx={{ fontSize: 13, color: "text.secondary" }} />
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        {labelForType(lesson.type)}
                        {lesson.estimatedMinutes ? ` · ${lesson.estimatedMinutes} phút` : ""}
                      </Typography>
                    </Stack>
                  </Box>
                </Box>
              );
            })}
            {mod.lessons.length === 0 ? (
              <Typography variant="caption" sx={{ px: 2.5, py: 1, color: "text.disabled" }}>
                Chưa có bài học
              </Typography>
            ) : null}
          </Stack>
          {i < modules.length - 1 ? <Box sx={{ borderBottom: "1px solid", borderColor: "divider", mx: 2.5, mt: 1 }} /> : null}
        </Box>
      ))}

      {modules.length === 0 ? (
        <Chip label="Khoá học chưa có nội dung" sx={{ mx: 2.5 }} />
      ) : null}
    </Box>
  );
}

function labelForType(type: string): string {
  switch (type) {
    case "VIDEO":
      return "Video";
    case "QUIZ":
      return "Trắc nghiệm";
    case "DISCUSSION":
      return "Thảo luận";
    default:
      return "Bài đọc";
  }
}
