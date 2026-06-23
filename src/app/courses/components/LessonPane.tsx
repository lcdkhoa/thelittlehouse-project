"use client";

import { ArrowBack, ArrowForward, EventBusyOutlined, ScheduleOutlined } from "@mui/icons-material";
import { Box, Button, Chip, Paper, Stack, Typography } from "@mui/material";
import { format } from "date-fns";
import Link from "next/link";
import ModernAlert from "@/components/ModernAlert";
import VideoEmbed from "@/components/content/VideoEmbed";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import { useTranslation } from "@/contexts/LocaleContext";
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
  preview,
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
  preview: boolean;
  prevHref: string | null;
  nextHref: string | null;
}) {
  const { t } = useTranslation();
  if (!lesson || !module) {
    return (
      <Box sx={{ flex: 1, p: { xs: 3, md: 6 } }}>
        <Typography variant="h4">{t("courses.player.noLessons")}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t("courses.player.noContentDetail")}
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
      {/* Scrollable content — only this area scrolls, so the nav bar below stays
          pinned regardless of content length. */}
      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        <Box sx={{ maxWidth: 900, mx: "auto", p: { xs: 3, md: 6 } }}>
          {preview ? (
            <ModernAlert severity="info" sx={{ mb: 3 }}>
              {t("courses.player.previewBanner")}
            </ModernAlert>
          ) : null}
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
            <Chip size="small" label={labelForType(lesson.type, t)} variant="outlined" />
            {lesson.optional ? <Chip size="small" label={t("courses.player.optional")} /> : null}
          </Stack>
          <Typography variant="h2" sx={{ mb: 3 }}>
            {lesson.title}
          </Typography>

          {module.lock.locked ? (
            <LockedView module={module} t={t} />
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
              preview={preview}
              t={t}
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
                preview={preview}
              />
            </Box>
          ) : null}
        </Box>
      </Box>

      {/* Prev / next navigation — pinned footer, always visible. */}
      <Box
        sx={{
          flexShrink: 0,
          borderTop: "1px solid",
          borderColor: "divider",
          bgcolor: "background.paper",
        }}
      >
        <Stack
          direction="row"
          sx={{
            justifyContent: "space-between",
            maxWidth: 900,
            mx: "auto",
            px: { xs: 3, md: 6 },
            py: 2,
          }}
        >
          <Button
            component={Link}
            href={prevHref ?? "#"}
            disabled={!prevHref}
            startIcon={<ArrowBack />}
            sx={{ visibility: prevHref ? "visible" : "hidden" }}
          >
            {t("courses.player.prevItem")}
          </Button>
          <Button
            component={Link}
            href={nextHref ?? "#"}
            disabled={!nextHref}
            endIcon={<ArrowForward />}
            variant="contained"
            sx={{ visibility: nextHref ? "visible" : "hidden" }}
          >
            {t("courses.player.nextItem")}
          </Button>
        </Stack>
      </Box>
    </Box>
  );
}

type TFn = (key: string, params?: Record<string, string | number>) => string;

function LessonBody({
  type,
  lessonId,
  videoUrl,
  content,
  title,
  isAuthenticated,
  currentUserId,
  canModerate,
  preview,
  t,
}: {
  type: string;
  lessonId: string;
  videoUrl: string | null;
  content: unknown;
  title: string;
  isAuthenticated: boolean;
  currentUserId: string | null;
  canModerate: boolean;
  preview: boolean;
  t: TFn;
}) {
  if (type === "VIDEO") {
    return videoUrl ? (
      <VideoEmbed url={videoUrl} title={title} />
    ) : (
      <EmptyNote text={t("courses.player.noVideoSource")} />
    );
  }
  if (type === "QUIZ") {
    return <QuizRunner lessonId={lessonId} isAuthenticated={isAuthenticated} preview={preview} />;
  }
  if (type === "DISCUSSION") {
    return (
      <DiscussionThread
        lessonId={lessonId}
        currentUserId={currentUserId}
        canModerate={canModerate}
        isAuthenticated={isAuthenticated}
        preview={preview}
      />
    );
  }
  if (isEmptyDoc(content)) {
    return <EmptyNote text={t("courses.player.readingComingSoon")} />;
  }
  return <Box sx={{ maxWidth: 720 }}>{renderDoc(content)}</Box>;
}

function LockedView({ module, t }: { module: PlayerModule; t: TFn }) {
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
          <Typography variant="h5">{t("courses.player.lock.notOpenTitle")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t("courses.player.lock.opensAt", {
              date: format(lock.availableFrom, "HH:mm dd/MM/yyyy"),
            })}
          </Typography>
        </Stack>
      ) : scheduleAfter && lock.availableUntil ? (
        <Stack spacing={1.5} sx={{ alignItems: "flex-start" }}>
          <EventBusyOutlined sx={{ fontSize: 40, color: "text.secondary" }} />
          <Typography variant="h5">{t("courses.player.lock.closedTitle")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t("courses.player.lock.closedAt", {
              date: format(lock.availableUntil, "HH:mm dd/MM/yyyy"),
            })}
          </Typography>
        </Stack>
      ) : needsPassword ? (
        <UnlockForm moduleId={module.id} />
      ) : (
        <Typography variant="body2" color="text.secondary">
          {t("courses.player.lock.locked")}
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

function labelForType(type: string, t: TFn): string {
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
