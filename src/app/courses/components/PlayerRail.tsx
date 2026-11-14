"use client";

import { Box, LinearProgress, Stack, Typography } from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import { format } from "date-fns";
import Link from "next/link";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import {
  ArrowIcon,
  CalendarIcon,
  ChevronIcon,
  HomeIcon,
  KeyIcon,
  LockIcon,
  PencilIcon,
} from "@/components/icons";
import LessonTypeIcon, { type LessonType } from "@/components/LessonTypeIcon";
import ModernChip from "@/components/ModernChip";
import NumberBadge from "@/components/NumberBadge";
import { hoverScrollbarSx, PLAYER_CARD_RADIUS_PX } from "@/lib/course-settings";
import type { PlayerGroup, PlayerModule } from "@/utils/get-course-player";

type TFn = (key: string, params?: Record<string, string | number>) => string;

/** Lý do một khoá nhóm đang chặn, dạng một dòng ngắn; null nếu không có gì để nói. */
function lockCaption(lock: NonNullable<PlayerGroup["lock"]>, t: TFn): string | null {
  if (lock.reasons.includes("schedule_before") && lock.availableFrom) {
    return t("courses.player.lockOpensAt", {
      date: format(new Date(lock.availableFrom), "dd/MM/yyyy"),
    });
  }
  if (lock.reasons.includes("schedule_after") && lock.availableUntil) {
    return t("courses.player.lockClosedAt", {
      date: format(new Date(lock.availableUntil), "dd/MM/yyyy"),
    });
  }
  return lock.reasons.includes("password") ? t("courses.player.lockPassword") : null;
}

/**
 * Left rail: collapsible module tree with per-module progress, per-lesson
 * status and an explicit lock state (password / schedule window). Fully
 * completed modules start collapsed; the module holding the current lesson
 * always starts open. The course-player (`/learn`) rail.
 */
export default function PlayerRail({
  modules,
  currentLessonId,
  courseSlug,
  courseTitle,
  preview = false,
  simulate = false,
  guestShareToken,
  showNotes = false,
  notesActive = false,
  backHref = "/courses",
  backLabel,
  trial,
}: {
  modules: PlayerModule[];
  currentLessonId: string | null;
  courseSlug: string;
  courseTitle: string;
  preview?: boolean;
  /** Mô phỏng học sinh chặt (D-349) — dính theo mọi liên kết bài, như preview. */
  simulate?: boolean;
  /** Guest share token (D-233) — kept on every lesson link so nav stays authorized. */
  guestShareToken?: string;
  /** Show the "My notes" entry (D-145 — authenticated, non-preview learners). */
  showNotes?: boolean;
  notesActive?: boolean;
  /** Where the top "back" arrow goes. Defaults to the course catalog. */
  backHref?: string;
  /** Label for the back arrow. Defaults to `courses.player.backToCourses`. */
  backLabel?: string;
  /** Chế độ học thử bài đầu (D-444): bài khác bài học thử hiện khoá và trỏ enrollHref. */
  trial?: { lessonId: string; enrollHref: string } | null;
}) {
  const { t } = useTranslation();
  // Preserve preview mode when navigating between lessons so the visit isn't
  // tracked as real progress.
  const previewSuffix = preview ? `&preview=1${simulate ? "&simulate=1" : ""}` : "";
  // A guest keeps the share token on every lesson link so navigation stays
  // authorized (the loader re-checks the token, D-233).
  const shareSuffix = guestShareToken ? `&share=${guestShareToken}` : "";
  const linkSuffix = `${previewSuffix}${shareSuffix}`;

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
  // The rail's back arrow points to the course overview (its "home"); the
  // catalog default applies only when no course-scoped backHref is given.
  const resolvedBackLabel =
    backLabel ??
    (backHref === "/courses"
      ? t("courses.player.backToCourses")
      : t("courses.player.backToCourseHome"));

  // "My notes" nav entry, rendered above the module tree.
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
        minHeight: 0,
        // Desktop: a floating card on the player ground. Mobile: rendered inside
        // a Drawer, so the card treatment (border/radius) drops to full-bleed.
        border: { md: "1px solid" },
        borderColor: { md: "divider" },
        borderRadius: { md: `${PLAYER_CARD_RADIUS_PX}px` },
        bgcolor: "background.paper",
        // The card clips; only the module list inside scrolls (see below), so
        // the back link + course title stay pinned instead of scrolling away.
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Pinned header — back link + course title stay put while the module
          list scrolls beneath them (D-242). */}
      <Box
        sx={{
          flexShrink: 0,
          borderBottom: "1px solid",
          borderColor: "divider",
          pt: 2,
          pb: 1.5,
        }}
      >
        {/* Outlined "back to course" pill with a house icon — a clear CTA the
            learner recognises as the way out, not a faint text link (D-244). */}
        <Box sx={{ px: 2.5, pb: 1.25 }}>
          <Box
            component={Link}
            href={backHref}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.75,
              width: "100%",
              px: 1.5,
              py: 0.875,
              borderRadius: "var(--lh-radius-sm)",
              border: "1px solid",
              borderColor: "divider",
              color: "text.secondary",
              bgcolor: "transparent",
              textDecoration: "none",
              transition: "background-color 140ms, border-color 140ms, color 140ms",
              "&:hover": {
                color: "primary.main",
                borderColor: "primary.main",
                bgcolor: "action.hover",
              },
            }}
          >
            <ArrowIcon size={16} sx={{ transform: "rotate(180deg)", flexShrink: 0 }} />
            <HomeIcon size={16} sx={{ flexShrink: 0 }} />
            <Typography
              variant="body2"
              sx={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {resolvedBackLabel}
            </Typography>
          </Box>
        </Box>

        <Typography variant="h5" sx={{ px: 2.5 }}>
          {courseTitle}
        </Typography>
      </Box>

      {/* Scroll area — only the module tree scrolls; a thin, inset scrollbar
          (scrollbar-gutter) keeps it clear of the card's rounded corner. */}
      <Box
        data-testid="rail-scroll"
        sx={(theme) => ({
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          py: 1.5,
          // Hover-only scrollbar, reserved gutter so nothing shifts (D-243).
          ...hoverScrollbarSx(theme),
        })}
      >
        {notesEntry}

        {modules.map((mod, i) => {
          const total = mod.lessons.length;
          const done = mod.lessons.filter((l) => l.status === "COMPLETED").length;
          const percent = total > 0 ? Math.round((done / total) * 100) : 0;
          const isCollapsed = !!collapsed[mod.id];

          return (
            <Box key={mod.id} sx={{ mb: 1 }}>
              {/* Module header: a collapse toggle over the lesson children. */}
              <Box
                component="button"
                type="button"
                onClick={() => toggle(mod.id)}
                aria-expanded={!isCollapsed}
                sx={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  textDecoration: "none",
                  border: 0,
                  background: "transparent",
                  bgcolor: "transparent",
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
                      color: "text.primary",
                      fontWeight: 700,
                      flex: 1,
                      lineHeight: 1.3,
                    }}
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
                      <span>
                        {done}/{total}
                      </span>{" "}
                      {t("courses.player.lessonShortUnit")}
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
                  <Stack
                    direction="row"
                    sx={{ alignItems: "center", gap: 0.5, mt: 0.5, ml: "32px" }}
                  >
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
                        <>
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
                            {/* Nhóm khoá (D-410): icon khoá trước tên, lý do ở dòng dưới. */}
                            {group.lock?.locked ? (
                              <LockIcon
                                size={12}
                                sx={{ color: "text.disabled", verticalAlign: "-2px", mr: 0.5 }}
                              />
                            ) : null}
                            {group.title}
                          </Typography>
                          {group.lock?.locked && lockCaption(group.lock, t) ? (
                            <Typography
                              variant="caption"
                              sx={{ display: "block", px: 2.5, pb: 0.5, color: "text.secondary" }}
                            >
                              {lockCaption(group.lock, t)}
                            </Typography>
                          ) : null}
                        </>
                      ) : null}
                      {group.lessons.map((lesson) => {
                        const active = lesson.id === currentLessonId;
                        const lessonDone = lesson.status === "COMPLETED";
                        const isTrialLocked = Boolean(trial && lesson.id !== trial.lessonId);
                        const lessonHref = isTrialLocked
                          ? trial!.enrollHref
                          : `/courses/${courseSlug}/learn?lesson=${lesson.id}${linkSuffix}`;
                        return (
                          <Box
                            key={lesson.id}
                            component={Link}
                            href={lessonHref}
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
                            <Box
                              component="span"
                              data-testid="rail-lesson-status"
                              sx={{
                                width: 20,
                                flexShrink: 0,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                lineHeight: 1,
                                color:
                                  isTrialLocked || lesson.lock.locked
                                    ? "text.disabled"
                                    : lessonDone
                                      ? "success.main"
                                      : active
                                        ? "primary.main"
                                        : "text.disabled",
                              }}
                            >
                              {isTrialLocked ? (
                                <>
                                  <LockIcon size={16} sx={{ color: "text.disabled" }} />
                                  <Box component="span" sx={visuallyHidden}>
                                    {t("courses.player.trialLocked")}
                                  </Box>
                                </>
                              ) : lesson.lock.locked ? (
                                <>
                                  <LockIcon size={16} sx={{ color: "text.disabled" }} />
                                  <Box component="span" sx={visuallyHidden}>
                                    {t("courses.player.statusLocked")}
                                  </Box>
                                </>
                              ) : lessonDone ? (
                                <Box
                                  component="span"
                                  role="img"
                                  sx={{ fontWeight: 700 }}
                                  aria-label={t("courses.player.statusCompleted")}
                                >
                                  ✓
                                </Box>
                              ) : active ? (
                                <Box
                                  component="span"
                                  role="img"
                                  sx={{ fontWeight: 700 }}
                                  aria-label={t("courses.player.statusCurrent")}
                                >
                                  ●
                                </Box>
                              ) : (
                                <Box
                                  component="span"
                                  role="img"
                                  aria-label={t("courses.player.statusIncomplete")}
                                >
                                  ○
                                </Box>
                              )}
                            </Box>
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
                                {/* MỜ LÀ CÓ CHỦ Ý — đừng "sửa" thành màu loại bài (D-383).
                                    Hàng này đã tiêu màu cho icon TRẠNG THÁI 18px ở trên
                                    (khoá / đã xong) và cho vạch active `borderLeft`. Icon
                                    loại bài chỉ 13px — cỡ mà hue khó phân biệt nhất — nên
                                    tô màu nó là đặt HAI nghĩa màu vào một hàng, đúng thứ
                                    ràng buộc "không mã hoá hai hệ bằng hue trên cùng một
                                    màn hình" cấm. Màu loại bài đã có ở đầu bài (LessonPane)
                                    và ở PlayerProgressBar. Có test chốt trạng thái này. */}
                                <LessonTypeIcon
                                  type={lesson.type as LessonType}
                                  tile={false}
                                  size={13}
                                  data-testid="rail-lesson-type-icon"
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
        borderRadius: "var(--lh-radius-sm)",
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
