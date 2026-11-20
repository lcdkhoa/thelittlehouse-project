"use client";

import { Box, Chip, Stack, Typography } from "@mui/material";
import Link from "next/link";
import ModernButton from "@/components/ModernButton";
import { useTranslation, type Locale } from "@/contexts/LocaleContext";
import type { UpcomingItem } from "@/lib/student-today";
import { bcp47, formatDate, vnDayStart } from "@/utils/format";
import { safeHref } from "@/utils/safe-href";

export interface UpcomingListProps {
  overdue: UpcomingItem[];
  overdueTotal?: number;
  upcoming: UpcomingItem[];
  now: Date;
}

export function formatUpcomingWhen(date: Date, now: Date, locale: Locale): string {
  const dayStartTarget = vnDayStart(date).getTime();
  const dayStartNow = vnDayStart(now).getTime();
  const diffDays = Math.round((dayStartTarget - dayStartNow) / 86_400_000);

  const timeStr = new Intl.DateTimeFormat(bcp47(locale), {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);

  if (diffDays === 0) {
    return locale === "vi" ? `Hôm nay, ${timeStr}` : `Today, ${timeStr}`;
  }
  if (diffDays === 1) {
    return locale === "vi" ? `Ngày mai, ${timeStr}` : `Tomorrow, ${timeStr}`;
  }
  if (diffDays === -1) {
    return locale === "vi" ? `Hôm qua, ${timeStr}` : `Yesterday, ${timeStr}`;
  }
  if (diffDays > 1 && diffDays < 7) {
    const weekday = new Intl.DateTimeFormat(bcp47(locale), {
      weekday: "long",
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(date);
    const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    return `${capitalized}, ${timeStr}`;
  }

  return formatDate(date, locale, { withTime: true });
}

export default function UpcomingList({ overdue, overdueTotal, upcoming, now }: UpcomingListProps) {
  const { t, locale } = useTranslation();

  const combined = [...overdue, ...upcoming].slice(0, 5);
  const shownOverdue = Math.min(overdue.length, 5);
  const hiddenOverdue = (overdueTotal ?? overdue.length) - shownOverdue;

  return (
    <Box component="section" sx={{ mb: 4 }}>
      <Typography
        variant="subtitle1"
        component="h2"
        sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
      >
        {t("myLearning.today.upcomingTitle")}
      </Typography>

      {combined.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          {t("myLearning.today.upcomingEmpty")}
        </Typography>
      ) : (
        <Stack spacing={0}>
          {combined.map((item, idx) => {
            const when = formatUpcomingWhen(item.at, now, locale);
            const isOverdue = item.status === "OVERDUE";
            const targetHref = item.lessonId
              ? `/courses/${item.courseSlug}/learn?lesson=${item.lessonId}`
              : `/courses/${item.courseSlug}`;
            const liveHref = safeHref(item.liveUrl);
            const safeLive = liveHref !== "#";

            return (
              <Box
                key={`${item.courseId}-${item.lessonId ?? "course"}-${item.at.toISOString()}-${idx}`}
                sx={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: { xs: 2, sm: 3 },
                  py: 1.5,
                  borderBottom: "1px solid",
                  borderColor: "divider",
                  "&:last-child": { borderBottom: "none" },
                }}
              >
                {/* ── Lề trái: thời điểm ── */}
                <Box
                  sx={{
                    width: { xs: 90, sm: 130 },
                    flexShrink: 0,
                    textAlign: "left",
                    color: isOverdue ? "error.main" : "text.secondary",
                    fontWeight: isOverdue ? 700 : 500,
                    fontSize: "var(--lh-text-xs)",
                    lineHeight: 1.4,
                  }}
                >
                  {when}
                </Box>

                {/* ── Nội dung bên phải ── */}
                <Box
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 1.5,
                  }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      component={Link}
                      href={targetHref}
                      variant="body2"
                      sx={{
                        fontWeight: 600,
                        color: "text.primary",
                        textDecoration: "none",
                        display: "block",
                        "&:hover": { color: "primary.main" },
                      }}
                    >
                      {item.title}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {item.courseTitle}
                      {item.className ? `, ${item.className}` : ""}
                    </Typography>
                  </Box>

                  {/* ── Nhãn trạng thái & nút hành động ── */}
                  <Stack direction="row" spacing={1} sx={{ flexShrink: 0, alignItems: "center" }}>
                    {item.kind === "DUE" && (
                      <Chip
                        size="small"
                        label={
                          item.status === "OVERDUE"
                            ? t("myLearning.today.tagOverdue")
                            : item.status === "SUBMITTED"
                              ? t("myLearning.today.tagSubmitted")
                              : t("myLearning.today.tagNotSubmitted")
                        }
                        color={
                          item.status === "OVERDUE"
                            ? "error"
                            : item.status === "SUBMITTED"
                              ? "success"
                              : "warning"
                        }
                        variant="outlined"
                        sx={{ fontSize: "var(--lh-text-2xs)", fontWeight: 600 }}
                      />
                    )}

                    {item.kind === "OPENS" && (
                      <Chip
                        size="small"
                        label={t("myLearning.today.tagOpens")}
                        variant="outlined"
                        sx={{ fontSize: "var(--lh-text-2xs)", fontWeight: 600 }}
                      />
                    )}

                    {item.kind === "LIVE" && (
                      <>
                        <Chip
                          size="small"
                          label={t("myLearning.today.tagLive")}
                          color="info"
                          variant="outlined"
                          sx={{ fontSize: "var(--lh-text-2xs)", fontWeight: 600 }}
                        />
                        {item.liveUrl &&
                          (safeLive ? (
                            <ModernButton
                              component="a"
                              href={liveHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              size="small"
                              buttonVariant="primary"
                            >
                              {t("myLearning.today.joinLive")}
                            </ModernButton>
                          ) : (
                            <ModernButton size="small" buttonVariant="primary" disabled>
                              {t("myLearning.today.joinLive")}
                            </ModernButton>
                          ))}
                      </>
                    )}
                  </Stack>
                </Box>
              </Box>
            );
          })}
        </Stack>
      )}

      {hiddenOverdue > 0 && (
        <Typography
          variant="caption"
          sx={{ color: "error.main", mt: 1.5, display: "block", fontWeight: 600 }}
        >
          {t("myLearning.today.overdueMore", { count: hiddenOverdue })}
        </Typography>
      )}

      {/* ── Liên kết Xem lịch ── */}
      <Box sx={{ mt: 2 }}>
        <Typography
          component={Link}
          href="/my-learning/schedule"
          variant="body2"
          sx={{
            fontWeight: 600,
            color: "primary.main",
            textDecoration: "none",
            "&:hover": { textDecoration: "underline" },
          }}
        >
          {t("myLearning.today.viewSchedule")} →
        </Typography>
      </Box>
    </Box>
  );
}
