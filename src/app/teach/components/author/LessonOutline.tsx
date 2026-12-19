"use client";

import { Box, Typography } from "@mui/material";
import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import { ArrowIcon, ChevronIcon, LockIcon, PlusIcon } from "@/components/icons";
import ModernLessonTypeIcon, { type LessonType } from "@/components/ModernLessonTypeIcon";
import ModernButton from "@/components/ModernButton";
import { useTranslation } from "@/contexts/LocaleContext";
import type { OutlineChapter } from "./outline";

export interface LessonOutlineProps {
  courseId: string;
  courseTitle: string;
  chapters: OutlineChapter[];
  currentLessonId: string;
  readiness: { ready: number; total: number } | null;
  onNavigate: (href: string) => void;
}

const storageKey = (courseId: string) => `lh:outline-collapsed:${courseId}`;

function readCollapsedSet(courseId: string, currentChapterId: string | undefined): Set<string> {
  const next = new Set<string>();
  try {
    const raw = window.localStorage.getItem(storageKey(courseId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === "string" && id !== currentChapterId) next.add(id);
        }
      }
    }
  } catch {
    // Bỏ qua lỗi đọc localStorage (chế độ riêng tư / SSR).
  }
  return next;
}

function writeCollapsedSet(courseId: string, collapsed: Set<string>) {
  try {
    window.localStorage.setItem(storageKey(courseId), JSON.stringify([...collapsed]));
  } catch {
    // Bỏ qua lỗi ghi localStorage.
  }
}

/** Mục lục khoá học trong bàn soạn bài: đầu dính, chương gập được, bài một dòng, thêm chương dính đáy. */
export default function LessonOutline({
  courseId,
  courseTitle,
  chapters,
  currentLessonId,
  readiness,
  onNavigate,
}: LessonOutlineProps) {
  const { t } = useTranslation();
  const currentChapterId = chapters.find((ch) =>
    ch.groups.some((g) => g.lessons.some((l) => l.id === currentLessonId)),
  )?.id;

  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    setCollapsed(readCollapsedSet(courseId, currentChapterId));
  }, [courseId, currentChapterId]);

  const toggleChapter = (chapterId: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(chapterId)) next.delete(chapterId);
      else next.add(chapterId);
      writeCollapsedSet(courseId, next);
      return next;
    });
  };

  const handleLink = (href: string) => (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    onNavigate(href);
  };

  const backHref = `/teach/courses/${courseId}`;
  const addChapterHref = `/teach/courses/${courseId}?add=module`;
  const lockedLabel = t("teach.outline.locked");
  const noContentLabel = t("teach.outline.noContent");

  return (
    <Box
      component="nav"
      aria-label={t("teach.author.outline")}
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
        bgcolor: "background.paper",
      }}
    >
      {/* Đầu dính */}
      <Box
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 1,
          bgcolor: "background.paper",
          borderBottom: 1,
          borderColor: "divider",
          px: 2,
          py: 1.5,
        }}
      >
        <Box
          component="a"
          href={backHref}
          onClick={handleLink(backHref)}
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 0.75,
            color: "text.secondary",
            textDecoration: "none",
            typography: "caption",
            fontWeight: 600,
            mb: 1,
            "&:hover": { color: "text.primary" },
          }}
        >
          <Box component="span" sx={{ display: "inline-flex", transform: "rotate(180deg)" }}>
            <ArrowIcon size={14} />
          </Box>
          <span>{t("teach.outline.backToCourse")}</span>
        </Box>

        <Typography
          variant="subtitle2"
          sx={{
            fontWeight: 700,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {courseTitle}
        </Typography>

        {readiness ? (
          <Typography variant="caption" sx={{ display: "block", color: "text.secondary", mt: 0.5 }}>
            {t("teach.outline.readiness", { ready: readiness.ready, total: readiness.total })}
          </Typography>
        ) : null}
      </Box>

      {/* Danh sách chương & bài cuộn riêng */}
      <Box sx={{ flex: 1, overflowY: "auto", px: 1.5, py: 1.5 }}>
        {chapters.map((chapter) => {
          const isCollapsed = collapsed.has(chapter.id);
          const addLessonHref = `/teach/courses/${courseId}?add=lesson&module=${chapter.id}`;

          return (
            <Box key={chapter.id} sx={{ mb: 2 }}>
              <Box
                component="button"
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => toggleChapter(chapter.id)}
                sx={{
                  width: "100%",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 1,
                  p: 0.75,
                  border: 0,
                  borderRadius: 1,
                  bgcolor: "transparent",
                  textAlign: "left",
                  cursor: "pointer",
                  color: "text.primary",
                  "&:hover": { bgcolor: "action.hover" },
                }}
              >
                <Box
                  sx={{
                    mt: 0.25,
                    display: "inline-flex",
                    color: "text.secondary",
                    transform: isCollapsed ? "rotate(-90deg)" : "rotate(0deg)",
                    transition: "transform 150ms ease",
                  }}
                >
                  <ChevronIcon size={14} />
                </Box>

                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="caption"
                    sx={{ display: "block", color: "text.secondary", fontWeight: 600 }}
                  >
                    {t("teach.outline.chapterMeta", {
                      n: chapter.number,
                      count: chapter.lessonCount,
                    })}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600, wordBreak: "break-word" }}>
                    {chapter.title}
                  </Typography>
                </Box>

                {chapter.locked ? (
                  <Box
                    component="span"
                    aria-label={lockedLabel}
                    title={lockedLabel}
                    sx={{ color: "text.disabled", display: "inline-flex", mt: 0.25 }}
                  >
                    <LockIcon size={14} />
                  </Box>
                ) : null}
              </Box>

              {!isCollapsed ? (
                <Box sx={{ mt: 0.5 }}>
                  {chapter.groups.map((group) => (
                    <Box key={group.id ?? "unsectioned"} sx={{ mb: 0.5 }}>
                      {group.title ? (
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 0.75,
                            pl: 3.5,
                            pr: 1,
                            py: 0.5,
                          }}
                        >
                          <Typography
                            variant="caption"
                            sx={{
                              flex: 1,
                              minWidth: 0,
                              color: "text.secondary",
                              fontWeight: 600,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {group.title}
                          </Typography>
                          {group.locked ? (
                            <Box
                              component="span"
                              aria-label={lockedLabel}
                              title={lockedLabel}
                              sx={{ color: "text.disabled", display: "inline-flex" }}
                            >
                              <LockIcon size={14} />
                            </Box>
                          ) : null}
                        </Box>
                      ) : null}

                      {group.lessons.map((lesson) => {
                        const isCurrent = lesson.id === currentLessonId;
                        const href = `/teach/lessons/${lesson.id}`;
                        return (
                          <Box
                            key={lesson.id}
                            component="a"
                            href={href}
                            aria-current={isCurrent ? "page" : undefined}
                            onClick={handleLink(href)}
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              gap: 1,
                              pl: 3.5,
                              pr: 1,
                              py: 0.75,
                              borderRadius: 1,
                              textDecoration: "none",
                              color: "text.primary",
                              bgcolor: isCurrent ? "action.selected" : "transparent",
                              "&:hover": {
                                bgcolor: isCurrent ? "action.selected" : "action.hover",
                              },
                            }}
                          >
                            <ModernLessonTypeIcon type={lesson.type as LessonType} size={22} />
                            <Typography
                              variant="body2"
                              sx={{
                                flex: 1,
                                minWidth: 0,
                                fontWeight: isCurrent ? 600 : 400,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {lesson.title}
                            </Typography>
                            {!lesson.hasContent ? (
                              <Box
                                component="span"
                                aria-label={noContentLabel}
                                title={noContentLabel}
                                sx={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: "50%",
                                  bgcolor: "warning.main",
                                  flexShrink: 0,
                                }}
                              />
                            ) : null}
                            {lesson.locked ? (
                              <Box
                                component="span"
                                aria-label={lockedLabel}
                                title={lockedLabel}
                                sx={{
                                  color: "text.disabled",
                                  display: "inline-flex",
                                  flexShrink: 0,
                                }}
                              >
                                <LockIcon size={14} />
                              </Box>
                            ) : null}
                          </Box>
                        );
                      })}
                    </Box>
                  ))}

                  <Box sx={{ pl: 3.5, mt: 0.5 }}>
                    <ModernButton
                      buttonVariant="ghost"
                      size="small"
                      component="a"
                      href={addLessonHref}
                      onClick={handleLink(addLessonHref)}
                      startIcon={<PlusIcon size={16} />}
                    >
                      {t("teach.author.addLesson")}
                    </ModernButton>
                  </Box>
                </Box>
              ) : null}
            </Box>
          );
        })}
      </Box>

      {/* Đáy dính */}
      <Box
        sx={{
          position: "sticky",
          bottom: 0,
          bgcolor: "background.paper",
          borderTop: 1,
          borderColor: "divider",
          px: 2,
          py: 1.25,
        }}
      >
        <ModernButton
          buttonVariant="ghost"
          size="small"
          component="a"
          href={addChapterHref}
          onClick={handleLink(addChapterHref)}
          startIcon={<PlusIcon size={16} />}
          sx={{ width: "100%", justifyContent: "flex-start" }}
        >
          {t("teach.author.addChapter")}
        </ModernButton>
      </Box>
    </Box>
  );
}
