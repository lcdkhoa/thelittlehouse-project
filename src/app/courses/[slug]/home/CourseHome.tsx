"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import {
  BookOpenIcon,
  CheckIcon,
  CircleIcon,
  ClipboardCheckIcon,
  LockIcon,
  PlayIcon,
} from "@/components/icons";
import LessonTypeIcon, { type LessonType } from "@/components/LessonTypeIcon";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";

type TFn = (key: string, params?: Record<string, string | number>) => string;

/**
 * Course "home" — the MAIN column of an enrolled learner's material browser
 * (D-221/D-222), Coursera-style. Rendered as `PlayerShell`'s `pane` slot: the
 * shared `PlayerRail` (browse mode) is the page's `rail`, this shows the
 * SELECTED module's header + lessons, centered like `/learn`. Picking a lesson
 * jumps into the player (`/learn?lesson=…`). Overview/marketing stays at
 * `/courses/[slug]`; this is where someone who's studying navigates content.
 */
export default function CourseHome({
  slug,
  modules,
  activeModuleId,
  preview = false,
}: {
  slug: string;
  modules: PlayerModule[];
  activeModuleId: string;
  /** Owner/admin "Xem thử" — carried through to lesson links so previewing a
   * course from /home doesn't record real progress (mirrors /learn's preview). */
  preview?: boolean;
}) {
  const { t } = useTranslation();
  const active = modules.find((m) => m.id === activeModuleId) ?? modules[0] ?? null;
  const previewSuffix = preview ? "&preview=1" : "";

  return (
    <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <Box
        data-testid="home-main"
        sx={{ flex: 1, minHeight: 0, overflowY: "auto", bgcolor: "background.default" }}
      >
        <Box sx={{ maxWidth: 760, mx: "auto", p: { xs: 3, md: 6 } }}>
          {active ? (
            <ModuleView module={active} slug={slug} previewSuffix={previewSuffix} t={t} />
          ) : (
            <Typography variant="body1" sx={{ color: "text.secondary" }}>
              {t("courses.home.empty")}
            </Typography>
          )}
        </Box>
      </Box>
    </Box>
  );
}

function ModuleView({
  module,
  slug,
  previewSuffix,
  t,
}: {
  module: PlayerModule;
  slug: string;
  previewSuffix: string;
  t: TFn;
}) {
  const done = module.lessons.filter((l) => l.status === "COMPLETED").length;
  const total = module.lessons.length;
  // "Started" drives the CTA label: any lesson touched → "Continue", else
  // "Get started" (the old code keyed off the resume lesson's own COMPLETED
  // status, which is always false, so it always read "Get started").
  const isStarted = module.lessons.some((l) => l.status !== "NOT_STARTED");
  // The lesson a "Continue / Get started" CTA should point at: the first
  // not-yet-completed lesson, else the first lesson.
  const resumeId = (module.lessons.find((l) => l.status !== "COMPLETED") ?? module.lessons[0])?.id;

  // "Còn lại" breakdown (Coursera-style) — only counts lessons not yet done.
  const remaining = module.lessons.filter((l) => l.status !== "COMPLETED");
  const videoLeft = remaining
    .filter((l) => l.type === "VIDEO" || l.type === "AUDIO")
    .reduce((sum, l) => sum + (l.estimatedMinutes ?? 0), 0);
  const readingLeft = remaining
    .filter((l) => l.type === "READING")
    .reduce((sum, l) => sum + (l.estimatedMinutes ?? 0), 0);
  const assessmentsLeft = remaining.filter(
    (l) => l.type === "QUIZ" || l.type === "ASSIGNMENT",
  ).length;

  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1.5 }}>
        {module.title}
      </Typography>

      {!module.lock.locked ? (
        <>
          {videoLeft > 0 || readingLeft > 0 || assessmentsLeft > 0 ? (
            <Stack
              direction="row"
              sx={{ gap: "8px 24px", flexWrap: "wrap", alignItems: "center", mb: 2 }}
            >
              {videoLeft > 0 ? (
                <BreakdownItem
                  icon={<PlayIcon size={16} />}
                  value={`${videoLeft} ${t("courses.home.minUnit")}`}
                  label={t("courses.home.videosLeft")}
                />
              ) : null}
              {readingLeft > 0 ? (
                <BreakdownItem
                  icon={<BookOpenIcon size={16} />}
                  value={`${readingLeft} ${t("courses.home.minUnit")}`}
                  label={t("courses.home.readingsLeft")}
                />
              ) : null}
              {assessmentsLeft > 0 ? (
                <BreakdownItem
                  icon={<ClipboardCheckIcon size={16} />}
                  value={String(assessmentsLeft)}
                  label={t("courses.home.assessmentsLeft")}
                />
              ) : null}
            </Stack>
          ) : null}

          {total > 0 ? (
            <LinearProgress
              variant="determinate"
              value={Math.round((done / total) * 100)}
              color={done === total ? "success" : "primary"}
              sx={{ height: 6, borderRadius: 3, bgcolor: "var(--lh-track)", mb: 2 }}
            />
          ) : null}

          {/* Divider separating the module header block from the lesson list —
              full-bleed to match the lesson rows' dividers (which use mx:-2). */}
          <Box sx={{ borderTop: "1px solid", borderColor: "divider", mx: -2, mb: 0.5 }} />
        </>
      ) : null}

      {module.lock.locked ? (
        <Stack
          direction="row"
          sx={{ alignItems: "center", gap: 1, color: "text.secondary", py: 2 }}
        >
          <LockIcon size={18} />
          <Typography variant="body2">{t("courses.home.moduleLocked")}</Typography>
        </Stack>
      ) : (
        module.groups.map((group, gi) => (
          <Box key={group.id ?? `ungrouped-${gi}`} sx={{ mt: gi === 0 ? 0 : 3 }}>
            {group.title ? (
              <Typography
                variant="subtitle2"
                sx={{
                  fontWeight: 700,
                  pt: 2,
                  mb: 0.5,
                  borderTop: "1px solid",
                  borderColor: "divider",
                }}
              >
                {group.title}
              </Typography>
            ) : null}
            <Stack sx={{ gap: 1 }}>
              {group.lessons.map((lesson) => (
                <LessonRow
                  key={lesson.id}
                  lesson={lesson}
                  slug={slug}
                  previewSuffix={previewSuffix}
                  isResume={lesson.id === resumeId}
                  isStarted={isStarted}
                  t={t}
                />
              ))}
            </Stack>
          </Box>
        ))
      )}
    </Box>
  );
}

/** One "còn lại" breakdown entry: muted icon + bold value + muted label. */
function BreakdownItem({
  icon,
  value,
  label,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
}) {
  return (
    <Stack direction="row" sx={{ alignItems: "center", gap: 1, color: "text.disabled" }}>
      {icon}
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        <Box component="span" sx={{ color: "text.primary", fontWeight: 700 }}>
          {value}
        </Box>{" "}
        {label}
      </Typography>
    </Stack>
  );
}

function LessonRow({
  lesson,
  slug,
  previewSuffix,
  isResume,
  isStarted,
  t,
}: {
  lesson: PlayerLesson;
  slug: string;
  previewSuffix: string;
  isResume: boolean;
  isStarted: boolean;
  t: TFn;
}) {
  const done = lesson.status === "COMPLETED";
  return (
    <Box
      component={Link}
      href={`/courses/${slug}/learn?lesson=${lesson.id}${previewSuffix}`}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1.75,
        // Horizontal inset so the rounded hover highlight has breathing room
        // around the content instead of hugging it (negative mx keeps the row
        // aligned with the header while the padding lives inside).
        px: 2,
        mx: -2,
        py: 1.5,
        textDecoration: "none",
        color: "text.primary",
        borderRadius: 3,
        "&:hover": { bgcolor: "action.hover" },
      }}
    >
      {/* Completed → a solid green dot with a white check (D-222); pending → a
          hollow circle. CheckCircleIcon is outline-only, so compose it. */}
      {done ? (
        <Box
          sx={{
            width: 22,
            height: 22,
            flexShrink: 0,
            borderRadius: "50%",
            bgcolor: "success.main",
            color: "success.contrastText",
            display: "grid",
            placeItems: "center",
          }}
        >
          <CheckIcon size={14} />
        </Box>
      ) : (
        <CircleIcon size={22} sx={{ color: "text.disabled", flexShrink: 0 }} />
      )}
      <LessonTypeIcon type={lesson.type as LessonType} size={38} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography variant="body1" sx={{ fontWeight: 600 }}>
          {lesson.optional ? `${t("courses.player.optionalPrefix")} ` : ""}
          {lesson.title}
        </Typography>
        <Stack
          direction="row"
          sx={{ alignItems: "center", gap: 0.75, mt: 0.25, color: "text.secondary" }}
        >
          <Typography variant="caption">
            {labelForType(lesson.type, t)}
            {lesson.estimatedMinutes
              ? ` · ${t("courses.player.minutes", { n: lesson.estimatedMinutes })}`
              : ""}
          </Typography>
        </Stack>
      </Box>
      {isResume ? (
        <ModernButton
          size="small"
          // The whole row is already a link to this lesson; the button is a
          // visual affordance, so it just mirrors the row's destination.
          sx={{ flexShrink: 0, pointerEvents: "none" }}
        >
          {isStarted ? t("courses.home.continue") : t("courses.home.start")}
        </ModernButton>
      ) : null}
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
    case "ASSIGNMENT":
      return t("courses.player.type.assignment");
    case "AUDIO":
      return t("courses.player.type.audio");
    default:
      return t("courses.player.type.reading");
  }
}
