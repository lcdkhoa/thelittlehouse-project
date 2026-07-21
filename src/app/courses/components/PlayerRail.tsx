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
import { tokens } from "@/styles/color";
import type { PlayerModule } from "@/utils/get-course-player";

/**
 * Left rail: collapsible module tree with per-module progress, per-lesson
 * status and an explicit lock state (password / schedule window). Fully
 * completed modules start collapsed; the module holding the current lesson
 * (or `activeModuleId`) always starts open. Shared by `/learn` (lesson player)
 * and `/home` (Coursera-style material browser, D-221/D-222/D-223) — the two
 * contexts differ only via `backHref`/`backLabel`, `activeModuleId` and the
 * `browse` flag (see below).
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
  backHref = "/courses",
  backLabel,
  activeModuleId = null,
  browse = false,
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
  /** Where the top "back" arrow goes. Defaults to the course catalog. */
  backHref?: string;
  /** Label for the back arrow. Defaults to `courses.player.backToCourses`. */
  backLabel?: string;
  /**
   * Module to highlight even without a current lesson (D-222, /home's browse
   * mode). Ignored on /learn (no module is "active" there outside of holding
   * the current lesson).
   */
  activeModuleId?: string | null;
  /**
   * Browse mode (D-222/D-223, /home): the rail is a pure module navigator — a
   * "Course Material" section header, module TITLES only (no per-module
   * count/progress/lock detail, no expandable lesson children, no chevron;
   * titles rendered in the brand color), and the grades/notes nav entries
   * move BELOW the module list. `/learn` never sets this, so its rail (an
   * expandable lesson tree) is unchanged.
   */
  browse?: boolean;
}) {
  const { t } = useTranslation();
  // Preserve preview mode when navigating between lessons so the visit isn't
  // tracked as real progress.
  const previewSuffix = preview ? "&preview=1" : "";

  // Collapse state, keyed by module id. Initial: completed modules collapsed,
  // except the one holding the current lesson or matching activeModuleId.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    for (const mod of modules) {
      const total = mod.lessons.length;
      const done = mod.lessons.filter((l) => l.status === "COMPLETED").length;
      const holdsCurrent = mod.lessons.some((l) => l.id === currentLessonId);
      init[mod.id] = total > 0 && done === total && !holdsCurrent && mod.id !== activeModuleId;
    }
    return init;
  });
  const toggle = (id: string) => setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  // /learn's rail points back to the course's /home (Ghi chú/Điểm live there
  // now, D-222); /home's own rail (default backHref) still points to the full
  // course catalog.
  const resolvedBackLabel =
    backLabel ??
    (backHref === "/courses"
      ? t("courses.player.backToCourses")
      : t("courses.player.backToCourseHome"));

  // Grades / notes nav entries, extracted so browse mode (/home) can render
  // them BELOW the module list while /learn keeps them above.
  const gradesEntry = showGrades ? (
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
      <RailIconTile icon={<ClipboardCheckIcon size={18} />} palette="warning" />
      <Typography variant="body2" sx={{ fontWeight: gradesActive ? 700 : 500 }}>
        {t("courses.grades.title")}
      </Typography>
    </Box>
  ) : null;

  const notesEntry = showNotes ? (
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
      <RailIconTile icon={<PencilIcon size={18} />} palette="secondary" />
      <Typography variant="body2" sx={{ fontWeight: notesActive ? 700 : 500 }}>
        {t("courses.notes.title")}
      </Typography>
    </Box>
  ) : null;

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
        href={backHref}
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
          {resolvedBackLabel}
        </Typography>
      </Box>

      <Typography variant="h5" sx={{ px: 2.5, pb: 1.5 }}>
        {courseTitle}
      </Typography>

      {/* /learn: grades/notes above the tree. /home (browse): a "Course
          Material" section header instead; the nav entries move below. */}
      {!browse ? gradesEntry : null}
      {!browse ? notesEntry : null}
      {browse ? (
        <Typography
          variant="caption"
          sx={{
            display: "block",
            px: 2.5,
            pt: 1,
            pb: 0.5,
            fontWeight: 800,
            letterSpacing: "0.09em",
            textTransform: "uppercase",
            color: "text.secondary",
          }}
        >
          {t("courses.home.courseMaterial")}
        </Typography>
      ) : null}

      {modules.map((mod, i) => {
        const total = mod.lessons.length;
        const done = mod.lessons.filter((l) => l.status === "COMPLETED").length;
        const percent = total > 0 ? Math.round((done / total) * 100) : 0;
        const isCollapsed = !!collapsed[mod.id];
        const isActiveModule = mod.id === activeModuleId;
        // Browse mode turns the header into a link to ?module= (built here so
        // no function prop has to cross the server→client boundary, D-223).
        const moduleHref = browse ? `/courses/${courseSlug}/home?module=${mod.id}` : undefined;

        return (
          <Box key={mod.id} sx={{ mb: 1 }}>
            {/* Module header: a collapse toggle on /learn; a navigable link to
                the module (D-222, /home) when `getModuleHref` is provided. */}
            <Box
              component={moduleHref ? Link : "button"}
              {...(moduleHref
                ? { href: moduleHref }
                : { type: "button", onClick: () => toggle(mod.id) })}
              aria-expanded={!isCollapsed}
              aria-current={moduleHref && isActiveModule ? "page" : undefined}
              sx={{
                display: "block",
                width: "100%",
                textAlign: "left",
                textDecoration: "none",
                border: 0,
                // Browse mode marks the active module with a left accent bar
                // (reserved on every row so active/inactive don't shift).
                borderLeft: browse ? "3px solid" : 0,
                borderColor: browse && isActiveModule ? "primary.main" : "transparent",
                background: "transparent",
                bgcolor: isActiveModule ? "action.selected" : "transparent",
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
                  sx={{
                    // Browse mode (/home): titles carry the brand color; /learn
                    // keeps the neutral tree treatment.
                    color: browse
                      ? isActiveModule
                        ? "primary.dark"
                        : "primary.main"
                      : isActiveModule
                        ? "primary.main"
                        : "text.primary",
                    fontWeight: browse && isActiveModule ? 800 : 700,
                    flex: 1,
                    lineHeight: 1.3,
                  }}
                >
                  {mod.title}
                </Typography>
                {!browse && mod.lock.locked ? (
                  mod.lock.reasons.includes("password") ? (
                    <KeyIcon size={15} sx={{ color: "warning.dark" }} />
                  ) : (
                    <LockIcon size={15} sx={{ color: "text.secondary" }} />
                  )
                ) : null}
                {!browse && total > 0 ? (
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
                {!browse ? (
                  <ChevronIcon
                    size={18}
                    sx={{
                      color: "text.secondary",
                      transition: "transform 160ms",
                      transform: isCollapsed ? "rotate(-90deg)" : "none",
                      "@media (prefers-reduced-motion: reduce)": { transition: "none" },
                    }}
                  />
                ) : null}
              </Stack>
              {!browse && total > 0 && !mod.lock.locked ? (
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
              {!browse && mod.lock.locked ? (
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

            {!browse && !isCollapsed ? (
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

      {/* Browse mode (/home): grades/notes live below the module list. A
          divider only when there's a module list above them to separate from. */}
      {browse && (gradesEntry || notesEntry) ? (
        <>
          {modules.length > 0 ? (
            <Box sx={{ borderTop: "1px solid", borderColor: "divider", mx: 1.5, mt: 1, mb: 1.5 }} />
          ) : null}
          {gradesEntry}
          {notesEntry}
        </>
      ) : null}
    </Box>
  );
}

/** A tinted icon square for rail nav entries — same treatment as the course
 * overview stat card (`Stat` in `src/components/StatStrip/index.tsx`), reused
 * here instead of a bare icon (D-222). */
function RailIconTile({
  icon,
  palette,
}: {
  icon: React.ReactNode;
  palette: "primary" | "secondary" | "success" | "error" | "warning" | "info";
}) {
  return (
    <Box
      sx={(theme) => ({
        width: 32,
        height: 32,
        flexShrink: 0,
        borderRadius: `${tokens.radius.sm}px`,
        display: "grid",
        placeItems: "center",
        bgcolor: `rgba(${(theme.vars || theme).palette[palette].mainChannel} / 0.12)`,
        color: `${palette}.main`,
      })}
    >
      {icon}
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
