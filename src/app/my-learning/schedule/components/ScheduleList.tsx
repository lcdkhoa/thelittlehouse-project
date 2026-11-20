"use client";

import { Box, Chip, Stack, Typography } from "@mui/material";
import Link from "next/link";
import ModernButton from "@/components/ModernButton";
import { useTranslation, type Locale } from "@/contexts/LocaleContext";
import type { UpcomingItem } from "@/lib/student-today";
import { bcp47, vnDayStart } from "@/utils/format";
import { safeHref } from "@/utils/safe-href";
import { formatUpcomingWhen } from "@/app/my-learning/components/today/UpcomingList";

export interface ScheduleListProps {
  overdue: UpcomingItem[];
  overdueTotal?: number;
  upcoming: UpcomingItem[];
  now: Date;
}

interface DayGroup {
  dayStartMs: number;
  date: Date;
  diffDays: number;
  items: UpcomingItem[];
}

function formatDayHeader(
  date: Date,
  diffDays: number,
  locale: Locale,
  t: (key: string) => string,
): string {
  if (diffDays === 0) {
    return t("myLearning.schedule.todayGroup");
  }
  if (diffDays === 1) {
    return t("myLearning.schedule.tomorrowGroup");
  }

  const raw = new Intl.DateTimeFormat(bcp47(locale), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);

  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export default function ScheduleList({ overdue, overdueTotal, upcoming, now }: ScheduleListProps) {
  const { t, locale } = useTranslation();

  const nowDayStartMs = vnDayStart(now).getTime();

  // Nhóm upcoming theo ngày VN
  const groupsMap = new Map<number, DayGroup>();

  for (const item of upcoming) {
    const dayDate = vnDayStart(item.at);
    const dayStartMs = dayDate.getTime();
    let group = groupsMap.get(dayStartMs);
    if (!group) {
      const diffDays = Math.round((dayStartMs - nowDayStartMs) / 86_400_000);
      group = {
        dayStartMs,
        date: item.at,
        diffDays,
        items: [],
      };
      groupsMap.set(dayStartMs, group);
    }
    group.items.push(item);
  }

  const sortedGroups = Array.from(groupsMap.values()).sort((a, b) => a.dayStartMs - b.dayStartMs);

  const isEmpty = overdue.length === 0 && upcoming.length === 0;

  if (isEmpty) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("myLearning.schedule.empty")}
      </Typography>
    );
  }

  return (
    <Box>
      {/* ── Nhóm Quá hạn ── */}
      {overdue.length > 0 && (
        <Box component="section" sx={{ mb: 4 }}>
          <Typography
            variant="subtitle2"
            component="h3"
            sx={{ fontWeight: 700, color: "error.main", mb: 1 }}
          >
            {t("myLearning.schedule.overdueGroup")}
          </Typography>

          <Stack spacing={0}>
            {overdue.map((item, idx) => {
              const when = formatUpcomingWhen(item.at, now, locale);
              const targetHref = item.lessonId
                ? `/courses/${item.courseSlug}/learn?lesson=${item.lessonId}`
                : `/courses/${item.courseSlug}`;

              return (
                <Box
                  key={`overdue-${item.courseId}-${item.lessonId ?? "course"}-${item.at.toISOString()}-${idx}`}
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
                  <Box
                    sx={{
                      width: { xs: 90, sm: 130 },
                      flexShrink: 0,
                      textAlign: "left",
                      color: "error.main",
                      fontWeight: 700,
                      fontSize: "var(--lh-text-xs)",
                      lineHeight: 1.4,
                    }}
                  >
                    {when}
                  </Box>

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

                    <Chip
                      size="small"
                      label={t("myLearning.today.tagOverdue")}
                      color="error"
                      variant="outlined"
                      sx={{ fontSize: "var(--lh-text-2xs)", fontWeight: 600, flexShrink: 0 }}
                    />
                  </Box>
                </Box>
              );
            })}
          </Stack>

          {overdueTotal != null && overdueTotal > overdue.length && (
            <Typography
              variant="caption"
              sx={{ color: "error.main", mt: 1.5, display: "block", fontWeight: 600 }}
            >
              {t("myLearning.schedule.overdueMore", { count: overdueTotal - overdue.length })}
            </Typography>
          )}
        </Box>
      )}

      {/* ── Các nhóm ngày sắp tới ── */}
      {sortedGroups.map((group) => {
        const headerText = formatDayHeader(group.date, group.diffDays, locale, t);

        return (
          <Box key={group.dayStartMs} component="section" sx={{ mb: 3 }}>
            <Typography
              variant="subtitle2"
              component="h3"
              sx={{ fontWeight: 700, color: "text.primary", mb: 1 }}
            >
              {headerText}
            </Typography>

            <Stack spacing={0}>
              {group.items.map((item, idx) => {
                const timeStr = new Intl.DateTimeFormat(bcp47(locale), {
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                  timeZone: "Asia/Ho_Chi_Minh",
                }).format(item.at);

                const targetHref = item.lessonId
                  ? `/courses/${item.courseSlug}/learn?lesson=${item.lessonId}`
                  : `/courses/${item.courseSlug}`;
                const liveHref = safeHref(item.liveUrl);
                const safeLive = liveHref !== "#";

                return (
                  <Box
                    key={`${group.dayStartMs}-${item.courseId}-${item.lessonId ?? "course"}-${item.at.toISOString()}-${idx}`}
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
                    {/* ── Lề trái: Giờ ── */}
                    <Box
                      sx={{
                        width: { xs: 60, sm: 80 },
                        flexShrink: 0,
                        textAlign: "left",
                        color: "text.secondary",
                        fontWeight: 600,
                        fontSize: "var(--lh-text-xs)",
                        lineHeight: 1.4,
                      }}
                    >
                      {timeStr}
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

                      {/* ── Nhãn & nút ── */}
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{ flexShrink: 0, alignItems: "center" }}
                      >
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
          </Box>
        );
      })}
    </Box>
  );
}
