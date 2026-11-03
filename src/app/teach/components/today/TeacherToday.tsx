"use client";

import { Box, Divider, Stack, Typography } from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import ModernButton from "@/components/ModernButton";
import Link from "next/link";
import { useTranslation } from "@/contexts/LocaleContext";
import type { TeacherToday as TeacherTodayData } from "@/lib/teacher-today";
import { bcp47, vnDayStart } from "@/utils/format";
import { resolveLocale } from "@/utils/resolve-locale";
import CreateCourseButton from "../CreateCourseButton";

interface TeacherTodayProps {
  data: TeacherTodayData;
  now: Date;
}

export default function TeacherToday({ data, now }: TeacherTodayProps) {
  const { t, locale } = useTranslation();

  if (!data.hasCourses) {
    return (
      <Box sx={{ py: 6, textAlign: "center" }}>
        <Typography
          variant="h5"
          component="h1"
          sx={{ fontWeight: 700, color: "text.primary", mb: 1 }}
        >
          {t("teach.today.emptyHeadline")}
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
          {t("teach.today.emptyState")}
        </Typography>
        <CreateCourseButton />
      </Box>
    );
  }

  const startOfToday = vnDayStart(now);

  const rawFormattedDate = new Intl.DateTimeFormat(bcp47(locale), {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(now);
  const formattedDate = rawFormattedDate.charAt(0).toUpperCase() + rawFormattedDate.slice(1);

  const headline =
    data.toGrade.total > 0
      ? t("teach.today.toGradeHeadline", { count: data.toGrade.total })
      : t("teach.today.noToGradeHeadline");

  const gradeActionText = t("teach.today.gradeAction", { count: data.toGrade.total });

  const displayedCount = data.toGrade.lessons.reduce((sum, l) => sum + l.count, 0);

  return (
    <Stack spacing={4}>
      {/* ── Top Header ── */}
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          justifyContent: "space-between",
          alignItems: { xs: "flex-start", sm: "center" },
          gap: 2,
          pb: 3,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Box>
          <Typography
            variant="caption"
            sx={{
              color: "text.secondary",
              fontWeight: 600,
              display: "block",
            }}
          >
            {formattedDate}
          </Typography>
          <Typography
            variant="h5"
            component="h1"
            sx={{ fontWeight: 700, color: "text.primary", mt: 0.5 }}
          >
            {headline}
          </Typography>
        </Box>
        {data.toGrade.total > 0 && data.toGrade.firstTarget && (
          <ModernButton
            component={Link}
            href={data.toGrade.firstTarget}
            buttonVariant="primary"
            sx={{ flexShrink: 0 }}
          >
            {gradeActionText}
          </ModernButton>
        )}
      </Box>

      {/* ── Khối 1: Chờ chấm ── */}
      <Box component="section">
        <Typography
          variant="subtitle1"
          component="h2"
          sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
        >
          {t("teach.today.sections.toGrade")}
        </Typography>
        {data.toGrade.lessons.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {t("teach.today.sections.noSubmissions")}
          </Typography>
        ) : (
          <Stack spacing={1}>
            {data.toGrade.lessons.map((lesson) => (
              <Box
                key={lesson.lessonId}
                sx={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: { xs: 2, sm: 3 },
                  py: 1,
                }}
              >
                <Box sx={{ width: { xs: 44, sm: 60 }, flexShrink: 0, textAlign: "right" }}>
                  <Typography
                    variant="h6"
                    component="span"
                    sx={{
                      fontWeight: 700,
                      color: "primary.main",
                      lineHeight: 1.2,
                      display: "block",
                    }}
                  >
                    {lesson.count}
                  </Typography>
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Link
                    href={`/teach/classroom/${lesson.courseId}/lessons/${lesson.lessonId}`}
                    style={{ textDecoration: "none" }}
                  >
                    <Typography
                      variant="body1"
                      sx={{
                        fontWeight: 600,
                        color: "text.primary",
                        "&:hover": { textDecoration: "underline" },
                      }}
                    >
                      {resolveLocale(lesson.lessonTitle, locale)}
                    </Typography>
                  </Link>
                  <Typography variant="body2" sx={{ color: "text.secondary" }}>
                    {resolveLocale(lesson.courseTitle, locale)}
                  </Typography>
                </Box>
              </Box>
            ))}
            {data.toGrade.total > displayedCount && (
              <Box sx={{ pl: { xs: "52px", sm: "72px" }, pt: 0.5 }}>
                <Link href="/teach/classroom?inbox=toGrade" style={{ textDecoration: "none" }}>
                  <Typography
                    variant="body2"
                    sx={{
                      color: "primary.main",
                      fontWeight: 600,
                      "&:hover": { textDecoration: "underline" },
                    }}
                  >
                    {t("teach.today.sections.viewAll")}
                  </Typography>
                </Link>
              </Box>
            )}
          </Stack>
        )}
      </Box>

      <Divider />

      {/* ── Khối 2: Buổi học trực tiếp ── */}
      <Box component="section">
        <Typography
          variant="subtitle1"
          component="h2"
          sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
        >
          {t("teach.today.sections.live")}
        </Typography>
        {data.live.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {t("teach.today.sections.noLive")}
          </Typography>
        ) : (
          <Stack spacing={1}>
            {data.live.map((session) => {
              const sessionDate = new Date(session.startsAt);
              const sessionDayStart = vnDayStart(sessionDate);
              const isToday = sessionDayStart.getTime() === startOfToday.getTime();

              const parts = new Intl.DateTimeFormat(bcp47(locale), {
                weekday: "long",
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
                timeZone: "Asia/Ho_Chi_Minh",
              }).formatToParts(sessionDate);
              const getPart = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
              const weekday = getPart("weekday");
              const day = getPart("day");
              const month = getPart("month");
              const hour = getPart("hour");
              const minute = getPart("minute");

              const timeStr = `${hour}:${minute}`;
              const dayMonthStr = locale === "vi" ? `${day}/${month}` : `${month}/${day}`;
              const timeLabel = isToday ? timeStr : dayMonthStr;

              const sessionDateTimeStr =
                locale === "vi"
                  ? `${weekday} ${day}/${month}, ${timeStr}`
                  : `${weekday}, ${month}/${day}, ${timeStr}`;

              return (
                <Box
                  key={session.id}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: { xs: 2, sm: 3 },
                    py: 1,
                  }}
                >
                  <Box sx={{ width: { xs: 44, sm: 60 }, flexShrink: 0, textAlign: "right" }}>
                    <Typography
                      variant="body2"
                      component="span"
                      sx={{
                        fontWeight: 700,
                        color: "text.secondary",
                        lineHeight: 1.5,
                        display: "block",
                      }}
                    >
                      {timeLabel}
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      flex: 1,
                      minWidth: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 2,
                      flexWrap: "wrap",
                    }}
                  >
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body1" sx={{ fontWeight: 600, color: "text.primary" }}>
                        {session.title}
                      </Typography>
                      <Typography variant="body2" sx={{ color: "text.secondary" }}>
                        {sessionDateTimeStr} · {resolveLocale(session.courseTitle, locale)}
                      </Typography>
                    </Box>
                    <ModernButton
                      component="a"
                      href={session.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      buttonVariant="secondary"
                      size="small"
                      sx={{ flexShrink: 0 }}
                    >
                      {t("teach.today.sections.joinSession")}
                      <Box component="span" sx={visuallyHidden}>
                        {" " + t("teach.today.sections.openInNewTab")}
                      </Box>
                    </ModernButton>
                  </Box>
                </Box>
              );
            })}
          </Stack>
        )}
      </Box>

      <Divider />

      {/* ── Khối 3: Quá hạn và liêm chính ── */}
      <Box component="section">
        <Typography
          variant="subtitle1"
          component="h2"
          sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
        >
          {t("teach.today.sections.overdueAndIntegrity")}
        </Typography>
        <Stack spacing={1}>
          <Box
            component={Link}
            href="/teach/classroom?inbox=overdue"
            sx={{
              display: "flex",
              alignItems: "center",
              gap: { xs: 2, sm: 3 },
              py: 1,
              textDecoration: "none",
              color: "inherit",
              "&:hover": { "& .item-title": { textDecoration: "underline" } },
            }}
          >
            <Box sx={{ width: { xs: 44, sm: 60 }, flexShrink: 0, textAlign: "right" }}>
              <Typography
                variant="h6"
                component="span"
                sx={{
                  fontWeight: 700,
                  color: data.overdue > 0 ? "error.main" : "text.secondary",
                  lineHeight: 1.2,
                  display: "block",
                }}
              >
                {data.overdue}
              </Typography>
            </Box>
            <Typography className="item-title" variant="body1" sx={{ color: "text.primary" }}>
              {t("teach.today.sections.overdue")}
            </Typography>
          </Box>

          <Box
            component={Link}
            href="/teach/classroom?inbox=integrity"
            sx={{
              display: "flex",
              alignItems: "center",
              gap: { xs: 2, sm: 3 },
              py: 1,
              textDecoration: "none",
              color: "inherit",
              "&:hover": { "& .item-title": { textDecoration: "underline" } },
            }}
          >
            <Box sx={{ width: { xs: 44, sm: 60 }, flexShrink: 0, textAlign: "right" }}>
              <Typography
                variant="h6"
                component="span"
                sx={{
                  fontWeight: 700,
                  color: data.integrity > 0 ? "warning.main" : "text.secondary",
                  lineHeight: 1.2,
                  display: "block",
                }}
              >
                {data.integrity}
              </Typography>
            </Box>
            <Typography className="item-title" variant="body1" sx={{ color: "text.primary" }}>
              {t("teach.today.sections.integrity")}
            </Typography>
          </Box>
        </Stack>
      </Box>

      <Divider />

      {/* ── Khối 4: Đã trả, chờ học sinh sửa ── */}
      <Box component="section">
        <Typography
          variant="subtitle1"
          component="h2"
          sx={{ fontWeight: 700, color: "text.primary", mb: 1.5 }}
        >
          {t("teach.today.sections.returned")}
        </Typography>
        <Box
          component={Link}
          href="/teach/classroom?inbox=returned"
          sx={{
            display: "flex",
            alignItems: "center",
            gap: { xs: 2, sm: 3 },
            py: 1,
            textDecoration: "none",
            color: "inherit",
            "&:hover": { "& .item-title": { textDecoration: "underline" } },
          }}
        >
          <Box sx={{ width: { xs: 44, sm: 60 }, flexShrink: 0, textAlign: "right" }}>
            <Typography
              variant="h6"
              component="span"
              sx={{ fontWeight: 700, color: "text.primary", lineHeight: 1.2, display: "block" }}
            >
              {data.returned}
            </Typography>
          </Box>
          <Typography className="item-title" variant="body1" sx={{ color: "text.primary" }}>
            {t("teach.today.sections.returnedDesc")}
          </Typography>
        </Box>
      </Box>
    </Stack>
  );
}
