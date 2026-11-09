"use client";

import { Box, Typography } from "@mui/material";
import { useId, useState } from "react";
import type { MouseEvent } from "react";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { useTranslation } from "@/contexts/LocaleContext";
import type { OutlineChapter } from "./outline";

/** Cột số thứ tự bên trái của từng dòng "ledger" trong chương trình. */
const ledgerGutterSx = { width: "72px", flexShrink: 0, textAlign: "right" } as const;

export interface CourseOutlineRailProps {
  courseId: string;
  chapters: OutlineChapter[];
  currentLessonId: string;
  onNavigate: (href: string) => void;
}

/** Cột "Chương trình" của màn soạn khoá học: chương → nhóm → bài. */
export default function CourseOutlineRail({
  courseId,
  chapters,
  currentLessonId,
  onNavigate,
}: CourseOutlineRailProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const listId = useId();

  // Liên kết nội bộ đi qua router của app thay vì tải lại cả trang.
  // Giữ hành vi mặc định khi mở tab mới bằng chuột giữa hoặc phím bổ trợ (D-442).
  const handleLink = (href: string) => (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    onNavigate(href);
  };

  const outlineLabel = t("teach.author.outline");
  const addChapterHref = `/teach/courses/${courseId}?add=module`;

  return (
    <Box component="nav" aria-label={outlineLabel}>
      {/* Nút gập/mở chỉ hiện ở màn nhỏ; từ md trở lên danh sách luôn mở. */}
      <ModernButton
        buttonVariant="ghost"
        size="small"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((prev) => !prev)}
        sx={{ display: { xs: "flex", md: "none" } }}
      >
        {outlineLabel}
      </ModernButton>

      <Box id={listId} sx={{ display: { xs: open ? "block" : "none", md: "block" } }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
          }}
        >
          <Typography component="h2" variant="h6">
            {outlineLabel}
          </Typography>
          <ModernButton
            buttonVariant="ghost"
            size="small"
            component="a"
            href={addChapterHref}
            onClick={handleLink(addChapterHref)}
          >
            {t("teach.author.addChapter")}
          </ModernButton>
        </Box>

        {chapters.map((chapter) => {
          const addLessonHref = `/teach/courses/${courseId}?add=lesson&module=${chapter.id}`;
          return (
            <Box key={chapter.id} sx={{ mt: 2 }}>
              <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2 }}>
                <Typography
                  variant="body2"
                  sx={{ ...ledgerGutterSx, fontWeight: 700, color: "primary.main" }}
                >
                  {t("teach.author.chapterN", { n: chapter.number })}
                </Typography>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600, wordBreak: "break-word" }}>
                    {chapter.title}
                  </Typography>
                  <Typography variant="caption" sx={{ color: "text.secondary" }}>
                    {t("teach.author.lessonCount", { count: chapter.lessonCount })}
                  </Typography>
                </Box>
              </Box>

              {chapter.groups.map((group) => (
                <Box key={group.id ?? "unsectioned"}>
                  {group.title ? (
                    <Typography
                      variant="caption"
                      sx={{ display: "block", mt: 1, color: "text.secondary", fontWeight: 600 }}
                    >
                      {group.title}
                    </Typography>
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
                          alignItems: "flex-start",
                          gap: 2,
                          px: 1,
                          py: 0.5,
                          borderRadius: 1,
                          textDecoration: "none",
                          color: "text.primary",
                          fontWeight: isCurrent ? 700 : 400,
                          backgroundColor: isCurrent ? "action.selected" : "transparent",
                          "&:hover": { backgroundColor: "action.hover" },
                        }}
                      >
                        <Box sx={{ ...ledgerGutterSx, color: "text.secondary" }}>
                          {lesson.number}
                        </Box>
                        <Box
                          sx={{
                            flex: 1,
                            minWidth: 0,
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: 1,
                          }}
                        >
                          <Box component="span" sx={{ wordBreak: "break-word" }}>
                            {lesson.title}
                          </Box>
                          <ModernChip
                            tone="neutral"
                            size="small"
                            label={t(`teach.lessonType.${lesson.type.toLowerCase()}.label`)}
                          />
                          {lesson.hasContent || isCurrent ? null : (
                            <ModernChip
                              tone="warning"
                              size="small"
                              label={t("teach.author.noContent")}
                            />
                          )}
                        </Box>
                      </Box>
                    );
                  })}
                </Box>
              ))}

              <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                <ModernButton
                  buttonVariant="ghost"
                  size="small"
                  component="a"
                  href={addLessonHref}
                  onClick={handleLink(addLessonHref)}
                >
                  {t("teach.author.addLesson")}
                </ModernButton>
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
