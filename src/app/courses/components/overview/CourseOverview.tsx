"use client";

import { Avatar, Box, Grid, Link as MuiLink, Paper, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useState } from "react";
import GroupCard from "@/components/GroupCard";
import {
  BookOpenIcon,
  ChartBarIcon,
  CheckCircleIcon,
  ClockIcon,
  FolderIcon,
  GraduationCapIcon,
  HelpIcon,
  InfoIcon,
  StackIcon,
} from "@/components/icons";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernFavoriteButton from "@/components/ModernFavoriteButton";
import ModernInformationCard from "@/components/ModernInformationCard";
import ModernShareButton from "@/components/ModernShareButton";
import ModernTabs, { type ModernTabItem } from "@/components/ModernTabs";
import PageContainer from "@/components/PageContainer";
import { Stat } from "@/components/StatStrip";
import { COURSE_ACCENTS, isCourseAccentKey } from "@/configs/course-accents";
import { useLocale, useTranslation } from "@/contexts/LocaleContext";
import { HEADER_HEIGHT } from "@/components/Header/visibility";
import { tokens } from "@/styles/color";
import { resolveLocale } from "@/utils/resolve-locale";
import EnrollCta from "./EnrollCta";
import ClassInviteBanner from "./ClassInviteBanner";
import SeriesCoursesTab from "./SeriesCoursesTab";
import SyllabusAccordion from "./SyllabusAccordion";
import type { OverviewData } from "./types";

/**
 * Coursera-style course overview page (D-147): hero + enroll CTA, a stat card
 * overlapping the hero, tabs (About / Content / Series), and a sidebar with the
 * instructor + Q&A placeholder. Everything rendered here is catalog metadata —
 * lesson bodies stay behind the /learn gate.
 */
export default function CourseOverview({
  data,
  isAuthenticated,
  viewerRole,
}: {
  data: OverviewData;
  isAuthenticated: boolean;
  /** Session role — `teacher` gets a blocked-enroll notice (D-150). */
  viewerRole: string | null;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [tab, setTab] = useState(0);

  const { course, instructor, stats, series } = data;
  const accent = isCourseAccentKey(course.accentKey) ? COURSE_ACCENTS[course.accentKey] : null;
  const levelLabel = (lvl: string) => t(`courses.index.levels.${lvl}`);
  const hasSeries = !!series && series.courses.length > 1;

  const visChip =
    course.visibility === "DRAFT"
      ? { tone: "warning" as const, label: t("courses.visibility.draft") }
      : course.visibility === "PRIVATE"
        ? { tone: "info" as const, label: t("courses.visibility.private") }
        : null;

  return (
    <>
      <div className="gradient-background" />
      <PageContainer tier="content" sx={{ pt: 4 }}>
        <ModernBreadcrumb
          items={[
            { label: t("common.home"), href: "/" },
            { label: t("courses.index.title"), href: "/courses" },
            { label: course.title },
          ]}
          sx={{ mb: 2 }}
        />
        {/* ─── Hero ─── */}
        <Box
          sx={{
            borderRadius: `${tokens.radius.xl}px`,
            border: "1px solid",
            borderColor: "divider",
            background: "var(--lh-hero-gradient)",
            borderTop: accent ? `4px solid ${accent.main}` : undefined,
            p: { xs: 3, md: 5 },
            overflow: "hidden",
          }}
        >
          <Grid container spacing={4} sx={{ alignItems: "center" }}>
            <Grid size={{ xs: 12, md: course.coverImage ? 7 : 12 }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                {course.category ? (
                  <ModernChip tone="brand" label={resolveLocale(course.category.name, locale)} />
                ) : null}
                {visChip ? <ModernChip tone={visChip.tone} label={visChip.label} /> : null}
              </Stack>
              <Typography variant="h3" component="h1" sx={{ mt: 1.5 }}>
                {course.title}
              </Typography>
              <Typography variant="body1" color="text.secondary" sx={{ mt: 1.5, maxWidth: 640 }}>
                {course.excerpt}
              </Typography>

              {instructor ? (
                <Stack direction="row" spacing={1} sx={{ alignItems: "center", mt: 2 }}>
                  <Avatar src={instructor.image ?? undefined} sx={{ width: 28, height: 28 }}>
                    {instructor.name.charAt(0).toUpperCase()}
                  </Avatar>
                  <Typography variant="body2" color="text.secondary">
                    {t("courses.overview.instructorTitle")}:{" "}
                    <MuiLink
                      component={Link}
                      href={`/instructor/${instructor.id}`}
                      sx={{ fontWeight: 700 }}
                    >
                      {instructor.name}
                    </MuiLink>
                  </Typography>
                </Stack>
              ) : null}

              <Stack
                direction="row"
                spacing={1.5}
                sx={{ alignItems: "center", mt: 3, flexWrap: "wrap", gap: 1.5 }}
              >
                <EnrollCta
                  courseId={course.id}
                  courseSlug={course.slug}
                  courseTitle={course.title}
                  isAuthenticated={isAuthenticated}
                  isTeacher={viewerRole === "teacher"}
                  enrolled={data.enrolled}
                  isOwnerOrAdmin={data.isOwnerOrAdmin}
                  progressPercent={data.progress?.percent ?? null}
                  canUnenroll={data.canUnenroll}
                />
                <Stack direction="row" spacing={0.5}>
                  {isAuthenticated ? (
                    <ModernFavoriteButton courseId={course.id} initialFavorited={data.favorited} />
                  ) : null}
                  <ModernShareButton
                    title={course.title}
                    privateNotice={course.visibility !== "PUBLIC"}
                  />
                </Stack>
              </Stack>
              {isAuthenticated ? <ClassInviteBanner courseId={course.id} /> : null}
            </Grid>

            {course.coverImage ? (
              <Grid size={{ xs: 12, md: 5 }}>
                <Box
                  sx={{
                    aspectRatio: "16/10",
                    borderRadius: `${tokens.radius.lg}px`,
                    backgroundImage: `url(${course.coverImage})`,
                    backgroundSize: "cover",
                    backgroundPosition: course.coverPosition ?? "center",
                    boxShadow: 3,
                  }}
                />
              </Grid>
            ) : null}
          </Grid>
        </Box>

        {/* ─── Stat card overlapping the hero ─── */}
        <Paper
          elevation={3}
          sx={{
            borderRadius: `${tokens.radius.md}px`,
            mt: -3,
            mx: { xs: 1, md: 4 },
            position: "relative",
            p: { xs: 2, sm: 2.5 },
            display: "flex",
            flexWrap: "wrap",
            gap: { xs: 2.5, sm: 4 },
            alignItems: "center",
          }}
        >
          <Stat
            icon={<StackIcon size={20} />}
            value={stats.moduleCount}
            label={t("courses.overview.stats.modules")}
            palette="primary"
          />
          <Stat
            icon={<BookOpenIcon size={20} />}
            value={stats.lessonCount}
            label={t("courses.overview.stats.lessons")}
            palette="success"
          />
          {stats.totalMinutes > 0 ? (
            <Stat
              icon={<ClockIcon size={20} />}
              value={t("courses.player.minutes", { n: stats.totalMinutes })}
              label={t("courses.overview.stats.duration")}
              palette="info"
            />
          ) : null}
          <Stat
            icon={<ChartBarIcon size={20} />}
            value={levelLabel(course.level)}
            label={t("courses.overview.stats.level")}
            palette="warning"
          />
          {course.category ? (
            <Stat
              icon={<FolderIcon size={20} />}
              value={resolveLocale(course.category.name, locale)}
              label={t("courses.overview.stats.category")}
              palette="secondary"
            />
          ) : null}
        </Paper>

        {/* ─── Tabs + sidebar ─── */}
        <Grid container spacing={4} sx={{ mt: 3 }}>
          <Grid size={{ xs: 12, md: 8 }}>
            {/* Single cohesive card: tabs header + tab content body */}
            <Paper
              elevation={0}
              sx={{
                borderRadius: `${tokens.radius.md}px`,
                overflow: "hidden",
              }}
            >
              {/* ─── Tab header on gradient strip ─── */}
              <Box
                sx={{
                  background: "var(--lh-hero-gradient)",
                  borderBottom: "1px solid",
                  borderBottomColor: "divider",
                  px: 1.5,
                  py: 0.75,
                }}
              >
                <ModernTabs
                  value={tab}
                  onChange={setTab}
                  fullWidth
                  ariaLabel={t("courses.overview.tabsLabel")}
                  sx={{
                    border: 0,
                    backgroundColor: "transparent",
                  }}
                  items={
                    [
                      { value: 0, label: t("courses.overview.tabs.about"), ...a11yProps(0) },
                      { value: 1, label: t("courses.overview.tabs.content"), ...a11yProps(1) },
                      hasSeries
                        ? { value: 2, label: t("courses.overview.tabs.series"), ...a11yProps(2) }
                        : null,
                    ].filter(Boolean) as ModernTabItem<number>[]
                  }
                />
              </Box>

              {/* ─── Tab panels ─── */}
              <Box sx={{ px: 3, py: 2.5 }}>
                {tab === 0 ? (
                  <Stack
                    spacing={2.5}
                    role="tabpanel"
                    id="overview-tabpanel-0"
                    aria-labelledby="overview-tab-0"
                  >
                    <Typography variant="body1" sx={{ whiteSpace: "pre-line", lineHeight: 1.85 }}>
                      {course.description || course.excerpt}
                    </Typography>

                    {course.outcomes.length > 0 ? (
                      <GroupCard label={t("courses.overview.outcomesTitle")}>
                        <Grid container spacing={1.5}>
                          {course.outcomes.map((outcome, i) => (
                            <Grid key={i} size={{ xs: 12, sm: 6 }}>
                              <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start" }}>
                                <CheckCircleIcon
                                  size={20}
                                  sx={{ color: "success.main", mt: 0.25, flexShrink: 0 }}
                                />
                                <Typography variant="body2">{outcome}</Typography>
                              </Stack>
                            </Grid>
                          ))}
                        </Grid>
                      </GroupCard>
                    ) : null}

                    {course.tags.length > 0 ? (
                      <GroupCard label={t("courses.overview.tagsTitle")}>
                        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
                          {course.tags.map((tag) => (
                            <ModernChip key={tag} tone="neutral" label={tag} />
                          ))}
                        </Stack>
                      </GroupCard>
                    ) : null}
                  </Stack>
                ) : null}

                {tab === 1 ? (
                  <Box role="tabpanel" id="overview-tabpanel-1" aria-labelledby="overview-tab-1">
                    <SyllabusAccordion modules={data.modules} />
                  </Box>
                ) : null}

                {tab === 2 && hasSeries ? (
                  <Box role="tabpanel" id="overview-tabpanel-2" aria-labelledby="overview-tab-2">
                    <SeriesCoursesTab
                      series={series!}
                      currentCourseId={course.id}
                      levelLabel={levelLabel}
                    />
                  </Box>
                ) : null}
              </Box>
            </Paper>
          </Grid>

          {/* ─── Sidebar: instructor + Q&A + details ─── */}
          <Grid size={{ xs: 12, md: 4 }}>
            <Stack
              spacing={2.5}
              sx={{
                position: { md: "sticky" },
                top: { md: `${HEADER_HEIGHT + 24}px` },
              }}
            >
              {instructor ? (
                <ModernInformationCard
                  title={t("courses.overview.instructorTitle")}
                  icon={<GraduationCapIcon size={16} sx={{ color: "primary.main" }} />}
                  actions={
                    <ModernButton
                      component={Link}
                      href={`/instructor/${instructor.id}`}
                      buttonVariant="secondary"
                      size="small"
                      withArrow
                    >
                      {t("courses.overview.viewProfile")}
                    </ModernButton>
                  }
                >
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                    <Avatar src={instructor.image ?? undefined} sx={{ width: 48, height: 48 }}>
                      {instructor.name.charAt(0).toUpperCase()}
                    </Avatar>
                    <Typography variant="h6" sx={{ fontSize: "1rem", minWidth: 0 }}>
                      {instructor.name}
                    </Typography>
                  </Stack>
                  {instructor.bio ? (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{
                        mt: 1.5,
                        display: "-webkit-box",
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {instructor.bio}
                    </Typography>
                  ) : null}
                </ModernInformationCard>
              ) : null}

              <ModernInformationCard
                title={t("courses.overview.qaTitle")}
                icon={<HelpIcon size={16} sx={{ color: "primary.main" }} />}
                actions={
                  <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                    <ModernButton buttonVariant="secondary" size="small" disabled>
                      {t("courses.overview.qaCta")}
                    </ModernButton>
                    <ModernChip tone="neutral" label={t("courses.overview.qaComingSoon")} />
                  </Stack>
                }
              >
                <Typography variant="body2" color="text.secondary">
                  {t("courses.overview.qaBody")}
                </Typography>
              </ModernInformationCard>

              {/* ─── Course details (moved from About tab) ─── */}
              <ModernInformationCard
                title={t("courses.overview.detailsTitle")}
                icon={<InfoIcon size={16} sx={{ color: "primary.main" }} />}
              >
                <Stack spacing={1} sx={{ "& hr": { my: 0.5 } }}>
                  <DetailRow
                    label={t("courses.overview.details.level")}
                    value={levelLabel(course.level)}
                  />
                  {course.category ? (
                    <DetailRow
                      label={t("courses.overview.details.category")}
                      value={resolveLocale(course.category.name, locale)}
                    />
                  ) : null}
                  <DetailRow
                    label={t("courses.overview.details.language")}
                    value={t("courses.overview.details.languageValue")}
                  />
                  <DetailRow
                    label={t("courses.overview.details.updated")}
                    value={new Date(course.updatedAt).toLocaleDateString(
                      locale === "vi" ? "vi-VN" : "en-US",
                      { year: "numeric", month: "long", day: "numeric" },
                    )}
                  />
                </Stack>
              </ModernInformationCard>
            </Stack>
          </Grid>
        </Grid>
      </PageContainer>
    </>
  );
}

/** Wire a Tab to its panel for screen readers (standard MUI a11y pattern). */
function a11yProps(index: number) {
  return {
    id: `overview-tab-${index}`,
    "aria-controls": `overview-tabpanel-${index}`,
  };
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: "baseline" }}>
      <Typography
        variant="body2"
        color="text.secondary"
        sx={{ width: 140, flexShrink: 0, fontWeight: 600 }}
      >
        {label}
      </Typography>
      <Typography variant="body2">{value}</Typography>
    </Stack>
  );
}
