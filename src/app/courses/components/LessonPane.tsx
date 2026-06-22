"use client";

import { ArrowBack, ArrowForward, EventBusyOutlined, ScheduleOutlined } from "@mui/icons-material";
import { Box, Button, Chip, Paper, Stack, Typography } from "@mui/material";
import { format } from "date-fns";
import Link from "next/link";
import VideoEmbed from "@/components/content/VideoEmbed";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import DiscussionThread from "./DiscussionThread";
import LessonActions from "./LessonActions";
import QuizRunner from "./QuizRunner";
import UnlockForm from "./UnlockForm";

export default function LessonPane({
  courseId,
  lesson,
  module,
  content,
  enrolled,
  isAuthenticated,
  currentUserId,
  canModerate,
  prevHref,
  nextHref,
}: {
  courseId: string;
  lesson: PlayerLesson | null;
  module: PlayerModule | null;
  content: unknown;
  enrolled: boolean;
  isAuthenticated: boolean;
  currentUserId: string | null;
  canModerate: boolean;
  prevHref: string | null;
  nextHref: string | null;
}) {
  if (!lesson || !module) {
    return (
      <Box sx={{ flex: 1, p: { xs: 3, md: 6 } }}>
        <Typography variant="h4">Chưa có bài học</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Khoá học này chưa có nội dung. Hãy quay lại sau.
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ flex: 1, minWidth: 0, overflowY: "auto" }}>
      <Box sx={{ maxWidth: 900, mx: "auto", p: { xs: 3, md: 6 } }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
          <Chip size="small" label={labelForType(lesson.type)} variant="outlined" />
          {lesson.optional ? <Chip size="small" label="Tuỳ chọn" /> : null}
        </Stack>
        <Typography variant="h2" sx={{ mb: 3 }}>
          {lesson.title}
        </Typography>

        {module.lock.locked ? (
          <LockedView module={module} />
        ) : (
          <LessonBody
            type={lesson.type}
            lessonId={lesson.id}
            videoUrl={lesson.videoUrl}
            content={content}
            title={lesson.title}
            isAuthenticated={isAuthenticated}
            currentUserId={currentUserId}
            canModerate={canModerate}
          />
        )}

        {/* Action bar */}
        {!module.lock.locked ? (
          <Box sx={{ mt: 5 }}>
            <LessonActions
              courseId={courseId}
              lessonId={lesson.id}
              enrolled={enrolled}
              completed={lesson.status === "COMPLETED"}
              isAuthenticated={isAuthenticated}
            />
          </Box>
        ) : null}

        {/* Prev / next navigation */}
        <Stack
          direction="row"
          sx={{
            justifyContent: "space-between",
            mt: 5,
            pt: 3,
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          <Button
            component={Link}
            href={prevHref ?? "#"}
            disabled={!prevHref}
            startIcon={<ArrowBack />}
            sx={{ visibility: prevHref ? "visible" : "hidden" }}
          >
            Mục trước
          </Button>
          <Button
            component={Link}
            href={nextHref ?? "#"}
            disabled={!nextHref}
            endIcon={<ArrowForward />}
            variant="contained"
            sx={{ visibility: nextHref ? "visible" : "hidden" }}
          >
            Mục tiếp theo
          </Button>
        </Stack>
      </Box>
    </Box>
  );
}

function LessonBody({
  type,
  lessonId,
  videoUrl,
  content,
  title,
  isAuthenticated,
  currentUserId,
  canModerate,
}: {
  type: string;
  lessonId: string;
  videoUrl: string | null;
  content: unknown;
  title: string;
  isAuthenticated: boolean;
  currentUserId: string | null;
  canModerate: boolean;
}) {
  if (type === "VIDEO") {
    return videoUrl ? (
      <VideoEmbed url={videoUrl} title={title} />
    ) : (
      <EmptyNote text="Bài học video này chưa có nguồn video." />
    );
  }
  if (type === "QUIZ") {
    return <QuizRunner lessonId={lessonId} isAuthenticated={isAuthenticated} />;
  }
  if (type === "DISCUSSION") {
    return (
      <DiscussionThread
        lessonId={lessonId}
        currentUserId={currentUserId}
        canModerate={canModerate}
        isAuthenticated={isAuthenticated}
      />
    );
  }
  if (isEmptyDoc(content)) {
    return <EmptyNote text="Nội dung bài đọc sẽ sớm được cập nhật." />;
  }
  return <Box sx={{ maxWidth: 720 }}>{renderDoc(content)}</Box>;
}

function LockedView({ module }: { module: PlayerModule }) {
  const { lock } = module;
  const scheduleBefore = lock.reasons.includes("schedule_before");
  const scheduleAfter = lock.reasons.includes("schedule_after");
  const needsPassword = lock.reasons.includes("password");

  return (
    <Paper
      variant="outlined"
      sx={{ p: { xs: 3, md: 5 }, borderRadius: "20px", borderStyle: "dashed", textAlign: "left" }}
    >
      {scheduleBefore && lock.availableFrom ? (
        <Stack spacing={1.5} sx={{ alignItems: "flex-start" }}>
          <ScheduleOutlined sx={{ fontSize: 40, color: "text.secondary" }} />
          <Typography variant="h5">Mô-đun chưa mở</Typography>
          <Typography variant="body2" color="text.secondary">
            Nội dung sẽ mở vào {format(lock.availableFrom, "HH:mm 'ngày' dd/MM/yyyy")}.
          </Typography>
        </Stack>
      ) : scheduleAfter && lock.availableUntil ? (
        <Stack spacing={1.5} sx={{ alignItems: "flex-start" }}>
          <EventBusyOutlined sx={{ fontSize: 40, color: "text.secondary" }} />
          <Typography variant="h5">Mô-đun đã đóng</Typography>
          <Typography variant="body2" color="text.secondary">
            Nội dung đã đóng từ {format(lock.availableUntil, "HH:mm 'ngày' dd/MM/yyyy")}.
          </Typography>
        </Stack>
      ) : needsPassword ? (
        <UnlockForm moduleId={module.id} />
      ) : (
        <Typography variant="body2" color="text.secondary">
          Mô-đun này hiện đang bị khoá.
        </Typography>
      )}
    </Paper>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <Box sx={{ py: 6, textAlign: "center" }}>
      <Typography variant="body2" color="text.secondary">
        {text}
      </Typography>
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
