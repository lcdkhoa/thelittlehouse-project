"use client";

import { Box, Chip, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useTranslation, type Locale } from "@/contexts/LocaleContext";
import type { RemarkItem } from "@/lib/student-today";
import { formatDate } from "@/utils/format";

export interface RemarksListProps {
  remarks: RemarkItem[];
  now: Date;
}

export function formatRelativeRemark(date: Date, now: Date, locale: Locale): string {
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);

  if (diffDays === 0) {
    return locale === "vi" ? "hôm nay" : "today";
  }
  if (diffDays === 1) {
    return locale === "vi" ? "hôm qua" : "yesterday";
  }
  if (diffDays > 1 && diffDays < 7) {
    const weekday = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
      weekday: "long",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(date);
    return locale === "vi" ? weekday.toLowerCase() : weekday;
  }

  return formatDate(date, locale);
}

export default function RemarksList({ remarks, now }: RemarksListProps) {
  const { t, locale } = useTranslation();

  return (
    <Box component="section" sx={{ mb: 4 }}>
      <Typography
        variant="subtitle1"
        component="h2"
        sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
      >
        {t("myLearning.today.remarksTitle")}
      </Typography>

      {remarks.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t("myLearning.today.remarksEmpty")}
        </Typography>
      ) : (
        <Stack spacing={0}>
          {remarks.map((item) => {
            const relativeTime = formatRelativeRemark(item.gradedAt, now, locale);
            const teacherText = item.teacherName
              ? t("myLearning.today.teacherBy", { name: item.teacherName })
              : "";
            const byText = teacherText ? `${teacherText}, ${relativeTime}` : relativeTime;

            // Định dạng điểm theo locale (vd: 8,5 ở tiếng Việt, 8.5 ở tiếng Anh)
            const formattedGrade =
              item.grade != null
                ? new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
                    maximumFractionDigits: 1,
                  }).format(item.grade)
                : null;

            return (
              <Box
                key={item.submissionId}
                sx={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: { xs: 2, sm: 3 },
                  py: 1.75,
                  borderBottom: "1px solid",
                  borderColor: "divider",
                  "&:last-child": { borderBottom: "none" },
                }}
              >
                {/* ── Lề trái: Điểm chữ tay & nhãn Cần sửa ── */}
                <Box
                  sx={{
                    width: { xs: 70, sm: 90 },
                    flexShrink: 0,
                    textAlign: "right",
                  }}
                >
                  {formattedGrade != null && (
                    <Typography
                      component="span"
                      data-hand="true"
                      data-testid="remark-grade"
                      sx={{
                        fontFamily: "var(--lh-font-hand)",
                        fontWeight: 700,
                        fontSize: "var(--lh-text-xl)",
                        color: "primary.main",
                        lineHeight: 1.1,
                        display: "block",
                      }}
                    >
                      {formattedGrade}
                    </Typography>
                  )}
                  {item.status === "RETURNED" && (
                    <Chip
                      size="small"
                      label={t("myLearning.today.needsRevision")}
                      color="warning"
                      variant="outlined"
                      sx={{
                        mt: 0.5,
                        fontSize: "var(--lh-text-2xs)",
                        fontWeight: 600,
                      }}
                    />
                  )}
                </Box>

                {/* ── Nội dung bên phải: Tên bài, lời phê chữ tay, người chấm ── */}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    component={Link}
                    href={`/courses/${item.courseSlug}/learn?lesson=${item.lessonId}`}
                    variant="body2"
                    sx={{
                      fontWeight: 600,
                      color: "text.primary",
                      textDecoration: "none",
                      display: "block",
                      "&:hover": { color: "primary.main" },
                    }}
                  >
                    {item.lessonTitle}
                  </Typography>

                  <Typography
                    data-hand="true"
                    data-testid="remark-feedback"
                    variant="body1"
                    sx={{
                      fontFamily: "var(--lh-font-hand)",
                      fontSize: "var(--lh-text-md)",
                      color: "text.primary",
                      lineHeight: 1.4,
                      my: 0.5,
                      whiteSpace: "pre-line",
                    }}
                  >
                    {item.feedback}
                  </Typography>

                  <Typography variant="caption" color="text.secondary">
                    {byText}
                  </Typography>
                </Box>
              </Box>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}
