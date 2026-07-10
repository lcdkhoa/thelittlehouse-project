"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import { format } from "date-fns";
import Link from "next/link";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  ArrowIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronIcon,
  CircleIcon,
  ClipboardCheckIcon,
  KeyIcon,
  LockIcon,
  PencilIcon,
} from "@/components/icons";
import LessonTypeIcon, { type LessonType } from "@/components/LessonTypeIcon";
import ModernChip from "@/components/ModernChip";
import NumberBadge from "@/components/NumberBadge";
import type { PlayerModule } from "@/utils/get-course-player";

/**
 * Left rail: collapsible module tree with per-module progress, per-lesson
 * status and an explicit lock state (password / schedule window). Fully
 * completed modules start collapsed; the module holding the current lesson
 * always starts open.
 */
export default function PlayerRail({
  modules,
  currentLessonId,
  courseSlug,
  courseTitle,
  preview = false,
  showGrades = false,
  gradesActive = false,
  showNotes = false,
  notesActive = false,
}: {
  modules: PlayerModule[];
  currentLessonId: string | null;
  courseSlug: string;
  courseTitle: string;
  preview?: boolean;
  /** Show the "My grades" entry (authenticated, non-preview learners). */
  showGrades?: boolean;
  gradesActive?: boolean;
  /** Show the "My notes" entry (D-145 — same audience as grades). */
  showNotes?: boolean;
  notesActive?: boolean;
}) {
  const { t } = useTranslation();
  // Preserve preview mode when navigating between lessons so the visit isn't
  // tracked as real progress.
  const previewSuffix = preview ? "&preview=1" : "";

  // Collapse state, keyed by module id. Initial: completed modules collapsed,
  // except the one holding the current lesson.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const mod of modules) {
      const total = mod.lessons.length;
      const done = mod.lessons.filter((l) => l.status === "COMPLETED").length;
      const holdsCurrent = mod.lessons.some((l) => l.id === currentLessonId);
      init[mod.id] = total > 0 && done === total && !holdsCurrent;
    }
    return init;
  });
  const toggle = (id: string) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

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
        <ArrowIcon size={18} sx={{ transform: "rotate(180deg)" }} />
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {t("courses.player.backToCourses")}
        </Typography>
      </Box>

      <Typography variant="h5" sx={{ px: 2.5, pb: 1.5 }}>
        {courseTitle}
      </Typography>

      {showGrades ? (
        <Box
          component={Link}
          href={`/courses/${courseSlug}/learn?view=grades`}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.25,
            mx: 1.5,
            mb: 1,
            px: 1,
            py: 1,
            borderRadius: 1.5,
            textDecoration: "none",
            color: gradesActive ? "primary.main" : "text.primary",
            bgcolor: gradesActive ? "action.selected" : "transparent",
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <ClipboardCheckIcon size={20} />
          <Typography variant="body2" sx={{ fontWeight: gradesActive ? 700 : 500 }}>
            {t("courses.grades.title")}
          </Typography>
        </Box>
      ) : null}

      {showNotes ? (
        <Box
          component={Link}
          href={`/courses/${courseSlug}/learn?view=notes`}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.25,
            mx: 1.5,
            mb: 1,
            px: 1,
            py: 1,
            borderRadius: 1.5,
            textDecoration: "none",
            color: notesActive ? "primary.main" : "text.primary",
            bgcolor: notesActive ? "action.selected" : "transparent",
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <PencilIcon size={20} />
          <Typography variant="body2" sx={{ fontWeight: notesActive ? 700 : 500 }}>
            {t("courses.notes.title")}
          </Typography>
        </Box>
      ) : null}

      {modules.map((mod, i) => {
        const total = mod.lessons.length;
        const done = mod.lessons.filter((l) => l.status === "COMPLETED").length;
        const percent = total > 0 ? Math.round((done / total) * 100) : 0;
        const isCollapsed = !!collapsed[mod.id];

        return (
          <Box key={mod.id} sx={{ mb: 1 }}>
            {/* Module header — a real button: toggles collapse, shows progress + lock. */}
            <Box
              component="button"
              type="button"
              aria-expanded={!isCollapsed}
              onClick={() => toggle(mod.id)}
              sx={{
                width: "100%",
                textAlign: "left",
                border: 0,
                background: "transparent",
                cursor: "pointer",
                px: 2.5,
                py: 1,
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                <NumberBadge
                  n={i + 1}
                  size={24}
                  sx={mod.lock.locked ? { bgcolor: "text.disabled" } : undefined}
                />
                <Typography
                  variant="caption"
                  sx={{ color: "text.primary", fontWeight: 700, flex: 1, lineHeight: 1.3 }}
                >
                  {mod.title}
                </Typography>
                {mod.lock.locked ? (
                  mod.lock.reasons.includes("password") ? (
                    <KeyIcon size={15} sx={{ color: "warning.dark" }} />
                  ) : (
                    <LockIcon size={15} sx={{ color: "text.secondary" }} />
                  )
                ) : null}
                {total > 0 ? (
                  <Typography
                    variant="caption"
                    sx={{
                      color: done === total ? "success.main" : "text.secondary",
                      fontWeight: 600,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {done}/{total}
                  </Typography>
                ) : null}
                <ChevronIcon
                  size={18}
                  sx={{
                    color: "text.secondary",
                    transition: "transform 160ms",
                    transform: isCollapsed ? "rotate(-90deg)" : "none",
                    "@media (prefers-reduced-motion: reduce)": { transition: "none" },
                  }}
                />
              </Stack>
              {total > 0 && !mod.lock.locked ? (
                <LinearProgress
                  variant="determinate"
                  value={percent}
                  color={done === total ? "success" : "primary"}
                  sx={{
                    mt: 0.75,
                    ml: "32px",
                    height: 3,
                    borderRadius: 2,
                    bgcolor: "var(--lh-track)",
                  }}
                />
              ) : null}
              {/* Lock detail: why + when. */}
              {mod.lock.locked ? (
                <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mt: 0.5, ml: "32px" }}>
                  {mod.lock.reasons.includes("schedule_before") && mod.lock.availableFrom ? (
                    <>
                      <CalendarIcon size={13} sx={{ color: "text.secondary" }} />
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        {t("courses.player.lockOpensAt", {
                          date: format(new Date(mod.lock.availableFrom), "dd/MM/yyyy"),
                        })}
                      </Typography>
                    </>
                  ) : mod.lock.reasons.includes("schedule_after") && mod.lock.availableUntil ? (
                    <>
                      <CalendarIcon size={13} sx={{ color: "text.secondary" }} />
                      <Typography variant="caption" sx={{ color: "text.secondary" }}>
                        {t("courses.player.lockClosedAt", {
                          date: format(new Date(mod.lock.availableUntil), "dd/MM/yyyy"),
                        })}
                      </Typography>
                    </>
                  ) : mod.lock.reasons.includes("password") ? (
                    <Typography variant="caption" sx={{ color: "warning.dark", fontWeight: 600 }}>
                      {t("courses.player.lockPassword")}
                    </Typography>
                  ) : null}
                </Stack>
              ) : null}
            </Box>

            {!isCollapsed ? (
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
                      const active = lesson.id === currentLessonId;
                      const lessonDone = lesson.status === "COMPLETED";
                      return (
                        <Box
                          key={lesson.id}
                          component={Link}
                          href={`/courses/${courseSlug}/learn?lesson=${lesson.id}${previewSuffix}`}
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
                            <LockIcon size={18} sx={{ color: "text.disabled" }} />
                          ) : lessonDone ? (
                            <CheckCircleIcon size={18} sx={{ color: "success.main" }} />
                          ) : (
                            <CircleIcon size={18} sx={{ color: "text.disabled" }} />
                          )}
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: active ? 600 : 400, lineHeight: 1.3 }}
                            >
                              {lesson.optional ? `${t("courses.player.optionalPrefix")} ` : ""}
                              {lesson.title}
                            </Typography>
                            <Stack
                              direction="row"
                              sx={{ alignItems: "center", gap: 0.5, mt: 0.25 }}
                            >
                              <LessonTypeIcon
                                type={lesson.type as LessonType}
                                tile={false}
                                size={13}
                                sx={{ color: "text.secondary" }}
                              />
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
                      <Box
                        sx={{ borderBottom: "1px solid", borderColor: "divider", mx: 2.5, my: 1 }}
                      />
                    ) : null}
                  </Box>
                ))}
                {mod.groups.length === 0 ? (
                  <Typography variant="caption" sx={{ px: 2.5, py: 1, color: "text.disabled" }}>
                    {t("courses.player.noLessons")}
                  </Typography>
                ) : null}
              </Stack>
            ) : null}
            {i < modules.length - 1 ? (
              <Box sx={{ borderBottom: "1px solid", borderColor: "divider", mx: 2.5, mt: 1 }} />
            ) : null}
          </Box>
        );
      })}

      {modules.length === 0 ? (
        <ModernChip tone="neutral" label={t("courses.player.noContent")} sx={{ mx: 2.5 }} />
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
    case "ASSIGNMENT":
      return t("courses.player.type.assignment");
    default:
      return t("courses.player.type.reading");
  }
}
