"use client";

import { Box, Stack, Typography } from "@mui/material";
import { visuallyHidden } from "@mui/utils";
import Link from "next/link";
import ModernAppPage from "@/components/ModernAppPage";
import ModernMarginRow from "@/components/ModernMarginRow";
import ModernButton from "@/components/ModernButton";
import {
  AlertCircleIcon,
  BulletListIcon,
  ClockIcon,
  PencilIcon,
  RestoreIcon,
  UsersIcon,
} from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import type { SubscriptionStatus } from "@/lib/subscription";
import type { TeacherToday as TeacherTodayData } from "@/lib/teacher-today";
import { bcp47, vnDayStart } from "@/utils/format";
import { resolveLocale } from "@/utils/resolve-locale";
import { safeHref } from "@/utils/safe-href";
import StarterChecklist from "./StarterChecklist";
import SubscriptionBanner from "./SubscriptionBanner";
import { waitingSince } from "./waiting";

interface TeacherTodayProps {
  data: TeacherTodayData;
  now: Date;
  subscription?: SubscriptionStatus | null;
}

const CARD_SX = {
  bgcolor: "background.paper",
  border: "1px solid",
  borderColor: "divider",
  borderRadius: "var(--lh-radius-md)",
  overflow: "hidden",
} as const;

const CARD_HEADER_SX = {
  minHeight: 52,
  px: 2.5,
  py: 1.5,
  borderBottom: "1px solid",
  borderColor: "divider",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 2,
} as const;

export default function TeacherToday({ data, now, subscription = null }: TeacherTodayProps) {
  const { t, locale } = useTranslation();

  if (!data.hasCourses) {
    return (
      <ModernAppPage title={t("teach.today.emptyHeadline")}>
        <Stack spacing={3}>
          <SubscriptionBanner status={subscription} />
          <StarterChecklist starter={data.starter} />
        </Stack>
      </ModernAppPage>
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

  const description =
    data.toGrade.total > 0
      ? t("teach.today.description", { date: formattedDate, count: data.toGrade.total })
      : t("teach.today.descriptionNone", { date: formattedDate });

  const actions =
    data.toGrade.total > 0 && data.toGrade.firstTarget ? (
      <ModernButton
        component={Link}
        href={data.toGrade.firstTarget}
        buttonVariant="primary"
        startIcon={<PencilIcon size={16} aria-hidden />}
      >
        {t("teach.today.gradeOldest")}
      </ModernButton>
    ) : undefined;

  const tallyItems = [
    {
      key: "toGrade",
      href: "/teach/classroom?inbox=toGrade",
      label: t("teach.today.sections.toGrade"),
      count: data.toGrade.total,
      color: data.toGrade.total > 0 ? "primary.dark" : "text.disabled",
      icon: <PencilIcon size={16} aria-hidden />,
    },
    {
      key: "returned",
      href: "/teach/classroom?inbox=returned",
      label: t("teach.today.sections.returned"),
      count: data.returned,
      color: data.returned > 0 ? "warning.dark" : "text.disabled",
      icon: <RestoreIcon size={16} aria-hidden />,
    },
    {
      key: "overdue",
      href: "/teach/classroom?inbox=overdue",
      label: t("teach.today.sections.overdue"),
      count: data.overdue,
      color: data.overdue > 0 ? "text.primary" : "text.disabled",
      icon: <ClockIcon size={16} aria-hidden />,
    },
    {
      key: "integrity",
      href: "/teach/classroom?inbox=integrity",
      label: t("teach.today.sections.integrity"),
      count: data.integrity,
      color: data.integrity > 0 ? "text.primary" : "text.disabled",
      icon: <AlertCircleIcon size={16} aria-hidden />,
    },
  ] as const;

  const reviewItems = tallyItems.slice(1);

  return (
    <ModernAppPage title={t("teach.nav.today")} description={description} actions={actions}>
      <Stack spacing={3}>
        <SubscriptionBanner status={subscription} />
        <StarterChecklist starter={data.starter} />

        {/* ── Dải 4 ô ── */}
        <Box
          data-testid="today-tally"
          sx={{
            ...CARD_SX,
            display: "grid",
            gridTemplateColumns: {
              xs: "repeat(2, minmax(0, 1fr))",
              sm: "repeat(4, minmax(0, 1fr))",
            },
          }}
        >
          {tallyItems.map((item, idx) => (
            <Box
              key={item.key}
              component={Link}
              href={item.href}
              sx={{
                p: 2,
                textDecoration: "none",
                color: "inherit",
                display: "flex",
                flexDirection: "column",
                gap: 0.5,
                borderRight: {
                  xs: idx % 2 === 0 ? "1px solid" : "none",
                  sm: idx < tallyItems.length - 1 ? "1px solid" : "none",
                },
                borderBottom: {
                  xs: idx < 2 ? "1px solid" : "none",
                  sm: "none",
                },
                borderColor: "divider",
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              <Box
                sx={{ display: "flex", alignItems: "center", gap: 0.75, color: "text.secondary" }}
              >
                {item.icon}
                <Typography variant="caption" sx={{ fontWeight: 600 }}>
                  {item.label}
                </Typography>
              </Box>
              <Typography
                variant="h4"
                component="span"
                sx={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 600,
                  color: item.color,
                  lineHeight: 1.2,
                }}
              >
                {item.count}
              </Typography>
              {item.count === 0 && (
                <Typography variant="caption" sx={{ color: "text.disabled" }}>
                  {t("teach.today.tallyNone")}
                </Typography>
              )}
            </Box>
          ))}
        </Box>

        {/* ── Hai cột ── */}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1.75fr) minmax(0, 1fr)" },
            gap: 2.5,
            alignItems: "start",
          }}
        >
          {/* ── Cột trái: Hàng chờ chấm ── */}
          <Box component="section" sx={CARD_SX}>
            <Box sx={CARD_HEADER_SX}>
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
                {t("teach.today.sections.queue")}
              </Typography>
              <Box
                component={Link}
                href="/teach/classroom?inbox=toGrade"
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.75,
                  color: "primary.main",
                  textDecoration: "none",
                  fontWeight: 600,
                  fontSize: "var(--lh-text-sm)",
                  "&:hover": { textDecoration: "underline" },
                }}
              >
                <BulletListIcon size={16} aria-hidden />
                {t("teach.today.sections.viewAll")}
              </Box>
            </Box>

            {data.toGrade.lessons.length === 0 ? (
              <Box sx={{ p: 2.5 }}>
                <Typography variant="body2" color="text.secondary">
                  {t("teach.today.sections.noSubmissions")}
                </Typography>
              </Box>
            ) : (
              <Box>
                {data.toGrade.lessons.map((lesson) => {
                  const waiting = waitingSince(new Date(lesson.oldestSubmittedAt), now);
                  const waitingText = t(waiting.key, { count: waiting.count });
                  const courseTitle = resolveLocale(lesson.courseTitle, locale);

                  return (
                    <ModernMarginRow
                      key={lesson.lessonId}
                      tone={waiting.stale ? "warning" : "default"}
                      margin={
                        <Box>
                          <Typography
                            variant="h4"
                            component="span"
                            sx={{
                              fontFamily: "var(--font-display)",
                              fontWeight: 600,
                              display: "block",
                              lineHeight: 1.2,
                            }}
                          >
                            {lesson.count}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {t("teach.today.unitSubmissions")}
                          </Typography>
                        </Box>
                      }
                      action={
                        <ModernButton
                          component={Link}
                          href={`/teach/grading/${lesson.lessonId}`}
                          buttonVariant="secondary"
                          size="small"
                          startIcon={<PencilIcon size={14} aria-hidden />}
                        >
                          {t("teach.today.gradeOne")}
                        </ModernButton>
                      }
                    >
                      <Typography
                        variant="body1"
                        sx={{
                          fontWeight: 600,
                          color: "text.primary",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {resolveLocale(lesson.lessonTitle, locale)}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        <Box
                          component="span"
                          sx={
                            waiting.stale ? { color: "warning.dark", fontWeight: 600 } : undefined
                          }
                        >
                          {waitingText}
                        </Box>
                        {`, ${courseTitle}`}
                      </Typography>
                    </ModernMarginRow>
                  );
                })}
              </Box>
            )}
          </Box>

          {/* ── Cột phải: Buổi học trực tiếp + Cần xem lại ── */}
          <Stack spacing={2.5}>
            <Box component="section" sx={CARD_SX}>
              <Box sx={CARD_HEADER_SX}>
                <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
                  {t("teach.today.sections.live")}
                </Typography>
              </Box>
              <Box sx={{ p: 2.5 }}>
                {data.live.length === 0 ? (
                  <Stack spacing={1.5} sx={{ alignItems: "flex-start" }}>
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 600, color: "text.primary" }}>
                        {t("teach.today.sections.noLive")}
                      </Typography>
                      <Typography variant="body2" color="text.secondary">
                        {t("teach.today.sections.noLiveHint")}
                      </Typography>
                    </Box>
                    <ModernButton
                      component={Link}
                      href="/teach/classroom"
                      buttonVariant="secondary"
                      size="small"
                      startIcon={<UsersIcon size={16} aria-hidden />}
                    >
                      {t("teach.today.sections.openClassroom")}
                    </ModernButton>
                  </Stack>
                ) : (
                  <Stack spacing={1.5}>
                    {data.live.map((session) => {
                      const sessionDate = new Date(session.startsAt);
                      const href = safeHref(session.url);
                      const safe = href !== "#";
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
                      const getPart = (type: string) =>
                        parts.find((p) => p.type === type)?.value ?? "";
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
                            gap: 2,
                          }}
                        >
                          <Typography
                            variant="body2"
                            component="span"
                            sx={{
                              fontWeight: 700,
                              color: "text.secondary",
                              flexShrink: 0,
                            }}
                          >
                            {timeLabel}
                          </Typography>
                          <Box
                            sx={{
                              flex: 1,
                              minWidth: 0,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 1.5,
                              flexWrap: "wrap",
                            }}
                          >
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Typography
                                variant="body1"
                                sx={{ fontWeight: 600, color: "text.primary" }}
                              >
                                {session.title}
                              </Typography>
                              <Typography variant="body2" sx={{ color: "text.secondary" }}>
                                {sessionDateTimeStr} · {resolveLocale(session.courseTitle, locale)}
                              </Typography>
                            </Box>
                            {safe ? (
                              <ModernButton
                                component="a"
                                href={href}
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
                            ) : (
                              <ModernButton
                                buttonVariant="secondary"
                                size="small"
                                sx={{ flexShrink: 0 }}
                                disabled
                              >
                                {t("teach.today.sections.joinSession")}
                              </ModernButton>
                            )}
                          </Box>
                        </Box>
                      );
                    })}
                  </Stack>
                )}
              </Box>
            </Box>

            <Box component="section" sx={CARD_SX}>
              <Box sx={CARD_HEADER_SX}>
                <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
                  {t("teach.today.sections.reviewAgain")}
                </Typography>
              </Box>
              <Stack>
                {reviewItems.map((item, idx) => (
                  <Box
                    key={item.key}
                    component={Link}
                    href={item.href}
                    sx={{
                      px: 2.5,
                      py: 1.5,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 2,
                      textDecoration: "none",
                      color: "inherit",
                      borderBottom: idx < reviewItems.length - 1 ? "1px solid" : "none",
                      borderColor: "divider",
                      "&:hover": { bgcolor: "action.hover" },
                    }}
                  >
                    <Typography variant="body2" sx={{ color: "text.primary" }}>
                      {item.label}
                    </Typography>
                    <Typography
                      variant="body2"
                      sx={{
                        fontWeight: 700,
                        color: item.count === 0 ? "text.disabled" : "text.primary",
                      }}
                    >
                      {item.count}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </Box>
          </Stack>
        </Box>
      </Stack>
    </ModernAppPage>
  );
}
