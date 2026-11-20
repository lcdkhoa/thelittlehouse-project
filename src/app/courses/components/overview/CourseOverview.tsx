"use client";

import { Avatar, Box, Grid, Link as MuiLink, Stack, Typography } from "@mui/material";
import Link from "next/link";
import GroupCard from "@/components/GroupCard";
import { BookOpenIcon, CheckCircleIcon } from "@/components/icons";
import ModernBreadcrumb from "@/components/ModernBreadcrumb";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernFavoriteButton from "@/components/ModernFavoriteButton";
import ModernShareButton from "@/components/ModernShareButton";
import PageContainer from "@/components/PageContainer";
import { useLocale, useTranslation } from "@/contexts/LocaleContext";
import { categoryBrowseHref, levelBrowseHref, type CourseLevel } from "@/lib/browse-routes";
import { cssPosition } from "@/utils/css-safe";
import { cssUrl } from "@/utils/css-url";
import { resolveLocale } from "@/utils/resolve-locale";
import EnrollCta from "./EnrollCta";
import ClassInviteBanner from "./ClassInviteBanner";
import SeriesCoursesTab from "./SeriesCoursesTab";
import CurriculumLedger from "./CurriculumLedger";
import type { OverviewData } from "./types";

/**
 * Trang khoá học một trang dọc (D-443, board Course):
 * Breadcrumb "Thư viện, {môn}, {cấp}", h1 + mô tả ngắn + meta giáo viên,
 * "Chương trình học" kiểu lề, phần giới thiệu & kết quả đạt được,
 * chuyên đề (khi > 1 khoá), thẻ giáo viên và cột phụ chứa bìa + CTA + bảng cấp học/ngôn ngữ/chứng chỉ.
 */
export default function CourseOverview({
  data,
  isAuthenticated,
  viewerRole,
  shareToken,
  trialHref,
}: {
  data: OverviewData;
  isAuthenticated: boolean;
  /** Session role — `teacher` gets a blocked-enroll notice (D-150). */
  viewerRole: string | null;
  /** Token chia sẻ cho khách (D-443 Guest #9). */
  shareToken?: string | null;
  /** Link học thử bài đầu (D-444) */
  trialHref?: string | null;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();

  const { course, instructor, stats, series } = data;
  const levelLabel = (lvl: string) => t(`courses.index.levels.${lvl}`);
  const hasSeries = !!series && series.courses.length > 1;

  // Author-supplied cover: quoted and validated before it reaches CSS (D-460 H2).
  const cover = cssUrl(course.coverImage);

  const visChip =
    course.visibility === "DRAFT"
      ? { tone: "warning" as const, label: t("courses.visibility.draft") }
      : course.visibility === "PRIVATE"
        ? { tone: "info" as const, label: t("courses.visibility.private") }
        : null;

  return (
    <>
      <div className="gradient-background" />
      <PageContainer tier="content" sx={{ pt: 4, pb: 8 }}>
        <ModernBreadcrumb
          items={
            [
              { label: t("common.home"), href: "/" },
              { label: t("courses.index.title"), href: "/courses" },
              course.category
                ? {
                    label: resolveLocale(course.category.name, locale),
                    href: categoryBrowseHref(course.category.slug),
                  }
                : null,
              course.level && course.level !== "MOI_CAP"
                ? {
                    label: levelLabel(course.level),
                    href: levelBrowseHref(course.level as CourseLevel),
                  }
                : null,
              { label: course.title },
            ].filter(Boolean) as { label: string; href?: string }[]
          }
          sx={{ mb: 3 }}
        />

        <Box
          sx={{
            display: "flex",
            flexDirection: { xs: "column", md: "row" },
            gap: { xs: 4, md: 6 },
            alignItems: "flex-start",
          }}
        >
          {/* ─── Cột chính: Thông tin, Chương trình học, Giới thiệu, Chuyên đề, Giáo viên ─── */}
          <Box sx={{ flex: { xs: "1 1 100%", md: "3 1 560px" }, minWidth: 0, width: "100%" }}>
            {/* 1. Header khoá học */}
            <Box component="section" sx={{ mb: 5 }}>
              <Stack
                direction="row"
                spacing={1}
                sx={{ alignItems: "center", flexWrap: "wrap", mb: 1.5 }}
              >
                {course.category ? (
                  <ModernChip tone="brand" label={resolveLocale(course.category.name, locale)} />
                ) : null}
                {visChip ? <ModernChip tone={visChip.tone} label={visChip.label} /> : null}
              </Stack>
              <Typography
                variant="h3"
                component="h1"
                sx={{
                  fontWeight: 700,
                  mb: 1.5,
                }}
              >
                {course.title}
              </Typography>
              <Typography
                variant="body1"
                color="text.secondary"
                sx={{ mb: 2, lineHeight: 1.6, maxWidth: 680 }}
              >
                {course.excerpt}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {instructor ? (
                  <>
                    {t("courses.overview.instructorTitle")}:{" "}
                    <MuiLink
                      component={Link}
                      href={`/instructor/${instructor.id}`}
                      sx={{ fontWeight: 700, color: "text.primary" }}
                    >
                      {instructor.name}
                    </MuiLink>
                    {" · "}
                  </>
                ) : null}
                {t("courses.index.lessonsCount", { n: stats.lessonCount })}
                {stats.totalMinutes > 0 ? (
                  <>
                    {" · "}
                    {stats.totalMinutes >= 60
                      ? t("courses.overview.approxHours", {
                          h: Math.round(stats.totalMinutes / 60),
                        })
                      : t("courses.player.minutes", { n: stats.totalMinutes })}
                  </>
                ) : null}
              </Typography>
            </Box>

            {/* 2. Chương trình học (CurriculumLedger) */}
            <Box component="section" sx={{ mb: 5 }}>
              <Typography variant="h4" component="h2" sx={{ fontWeight: 700, mb: 2.5 }}>
                {t("courses.overview.syllabusTitle")}
              </Typography>
              <CurriculumLedger modules={data.modules} />
            </Box>

            {/* 3. Giới thiệu khoá học */}
            <Box component="section" sx={{ mb: 5 }}>
              <Typography variant="h4" component="h2" sx={{ fontWeight: 700, mb: 2 }}>
                {t("courses.overview.aboutCourse")}
              </Typography>
              <Typography variant="body1" sx={{ whiteSpace: "pre-line", lineHeight: 1.85, mb: 3 }}>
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
                <Box sx={{ mt: 2.5 }}>
                  <GroupCard label={t("courses.overview.tagsTitle")}>
                    <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
                      {course.tags.map((tag) => (
                        <ModernChip key={tag} tone="neutral" label={tag} />
                      ))}
                    </Stack>
                  </GroupCard>
                </Box>
              ) : null}
            </Box>

            {/* 4. Chuyên đề (series) — chỉ khi có > 1 khoá */}
            {hasSeries ? (
              <Box component="section" sx={{ mb: 5 }}>
                <Typography variant="h4" component="h2" sx={{ fontWeight: 700, mb: 2.5 }}>
                  {t("courses.overview.seriesSectionTitle")}: {series.title}
                </Typography>
                <SeriesCoursesTab
                  series={series}
                  currentCourseId={course.id}
                  levelLabel={levelLabel}
                />
              </Box>
            ) : null}

            {/* 5. Giáo viên */}
            {instructor ? (
              <Box
                component="section"
                sx={{
                  p: 3,
                  borderRadius: "var(--lh-radius-lg)",
                  border: "1px solid",
                  borderColor: "divider",
                  display: "flex",
                  alignItems: "center",
                  gap: 2.5,
                  flexWrap: "wrap",
                  mb: 4,
                  bgcolor: "background.paper",
                }}
              >
                <Avatar
                  src={instructor.image ?? undefined}
                  sx={{ width: 56, height: 56, fontWeight: 700 }}
                >
                  {instructor.name.charAt(0).toUpperCase()}
                </Avatar>
                <Box sx={{ flex: 1, minWidth: 200 }}>
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    {instructor.name}
                  </Typography>
                  {instructor.bio ? (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{
                        mt: 0.5,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {instructor.bio}
                    </Typography>
                  ) : null}
                </Box>
                <ModernButton
                  component={Link}
                  href={`/instructor/${instructor.id}`}
                  buttonVariant="secondary"
                  size="small"
                  withArrow
                >
                  {t("courses.overview.viewTeacherPage")}
                </ModernButton>
              </Box>
            ) : null}

            {/* Lời mời vào lớp */}
            {isAuthenticated ? <ClassInviteBanner courseId={course.id} /> : null}
          </Box>

          {/* ─── Cột phụ (aside): Bìa, CTA, Bảng thông tin, Action ─── */}
          <Box
            component="aside"
            sx={{
              flex: { xs: "1 1 100%", md: "1 1 320px" },
              minWidth: { md: 320 },
              maxWidth: { md: 380 },
              width: "100%",
              p: 3,
              borderRadius: "var(--lh-radius-lg)",
              border: "1px solid",
              borderColor: "divider",
              bgcolor: "background.paper",
              display: "flex",
              flexDirection: "column",
              gap: 2.5,
            }}
          >
            {/* Bìa khoá học */}
            {cover ? (
              <Box
                sx={{
                  aspectRatio: "16/10",
                  borderRadius: "var(--lh-radius-md)",
                  backgroundImage: cover,
                  backgroundSize: "cover",
                  backgroundPosition: cssPosition(course.coverPosition) ?? "center",
                }}
              />
            ) : (
              <Box
                sx={{
                  aspectRatio: "16/10",
                  borderRadius: "var(--lh-radius-md)",
                  background: "var(--lh-media-gradient)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "primary.main",
                }}
              >
                <BookOpenIcon size={44} sx={{ opacity: 0.5 }} />
              </Box>
            )}

            {/* CTA Ghi danh */}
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
              shareToken={shareToken}
              trialHref={trialHref}
            />

            {/* Bảng Cấp học / Ngôn ngữ / Chứng chỉ */}
            <Box
              component="dl"
              sx={{
                m: 0,
                display: "flex",
                flexDirection: "column",
                gap: 1.5,
                pt: 1.5,
                borderTop: "1px solid",
                borderColor: "divider",
              }}
            >
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <Typography component="dt" variant="body2" color="text.secondary">
                  {t("courses.overview.stats.level")}
                </Typography>
                <Typography component="dd" variant="body2" sx={{ fontWeight: 700, m: 0 }}>
                  {levelLabel(course.level)}
                </Typography>
              </Box>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <Typography component="dt" variant="body2" color="text.secondary">
                  {t("courses.overview.language")}
                </Typography>
                <Typography component="dd" variant="body2" sx={{ fontWeight: 700, m: 0 }}>
                  {t("courses.overview.languageVi")}
                </Typography>
              </Box>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <Typography component="dt" variant="body2" color="text.secondary">
                  {t("courses.overview.certificate")}
                </Typography>
                <Typography component="dd" variant="body2" sx={{ fontWeight: 700, m: 0 }}>
                  {t("courses.overview.certificateQrVerified")}
                </Typography>
              </Box>
            </Box>

            {/* Yêu thích & Chia sẻ */}
            <Stack
              direction="row"
              spacing={1}
              sx={{
                pt: 1,
                borderTop: "1px solid",
                borderColor: "divider",
                justifyContent: "flex-end",
              }}
            >
              {isAuthenticated ? (
                <ModernFavoriteButton courseId={course.id} initialFavorited={data.favorited} />
              ) : null}
              <ModernShareButton
                title={course.title}
                privateNotice={course.visibility !== "PUBLIC"}
              />
            </Stack>
          </Box>
        </Box>
      </PageContainer>
    </>
  );
}
