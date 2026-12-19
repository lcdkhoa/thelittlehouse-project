"use client";

import { Avatar, Box, Card, CardContent, LinearProgress, Stack, Typography } from "@mui/material";
import Link from "next/link";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import { GraduationCapIcon, HeartIcon, SearchIcon } from "@/components/icons";
import { useTranslation, useLocale } from "@/contexts/LocaleContext";
import { computeCourseProgress } from "@/utils/course-progress";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";
import { COURSE_LEVELS } from "@/lib/validation";
import { categoryBrowseHref, levelBrowseHref } from "@/lib/browse-routes";
import React from "react";
import CourseCard, {
  type ClientCourse,
  type ClientCourseCategory,
  type ClientModule,
} from "./CourseCard";

/** A category facet for the filter chips (carries its group for grouped rendering). */
interface ClientCategory {
  slug: string;
  name: LocalizedString;
  group: string;
  groupName: LocalizedString;
  /** Khoá icon môn học (`Category.icon`); null = dùng mặc định theo slug (D-362). */
  icon?: string | null;
}

interface ClientActiveCourse {
  id: string;
  title: string;
  slug: string;
  coverImage: string | null;
  coverPosition: string | null;
  category: ClientCourseCategory | null;
  excerpt: string | null;
  modules: ClientModule[];
}

interface ClientActiveEnrollment {
  id: string;
  userId: string;
  courseId: string;
  enrolledAt: string;
  updatedAt: string;
  lastLessonId: string | null;
  course: ClientActiveCourse;
}

interface CoursesIndexClientProps {
  dbUserName: string | null;
  query: string;
  favFilter: boolean;
  isSignedIn: boolean;
  /** Vẫn cần dù đã gỡ chip: đây là thứ nuôi rail theo nhóm bên dưới. */
  categories: ClientCategory[];
  courses: ClientCourse[];
  activeEnrollment: ClientActiveEnrollment | null;
  activeProgress: {
    total: number;
    completed: number;
    percent: number;
  } | null;
  completedLessonIds: string[];
  favoritedCourseIds: string[];
}

export default function CoursesIndexClient({
  dbUserName,
  query,
  favFilter,
  isSignedIn,
  categories,
  courses,
  activeEnrollment,
  activeProgress,
  completedLessonIds,
  favoritedCourseIds,
}: CoursesIndexClientProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  // Bộ icon theo môn (D-362) không còn bề mặt nào ở trang này sau khi hàng chip
  // lọc bị gỡ: nó sống ở mega-menu "Khám phá" và ở trang môn. Đừng gọi
  // `useFeature` ở đây chỉ để đó — cổng không dùng là cổng chết.
  const completedLessonIdsSet = React.useMemo(
    () => new Set(completedLessonIds),
    [completedLessonIds],
  );

  const getCourseProgress = (courseModules: { lessons: { id: string; optional: boolean }[] }[]) =>
    computeCourseProgress(courseModules, completedLessonIdsSet);

  // Chỉ còn HAI trục ở trang này: từ khoá tìm kiếm và Yêu thích. Duyệt theo môn
  // hay cấp học đã dọn sang trang riêng, nên link ở đây không mang chúng nữa.
  const buildFilterLink = (patch: { fav?: boolean }) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (patch.fav ?? favFilter) params.set("fav", "1");
    return `/courses?${params.toString()}`;
  };

  const levelLabel = (lvl: string) => t(`courses.index.levels.${lvl}`);

  // Group the in-use categories by their group for grouped chip rows (the query
  // already ordered them group → sortOrder, so groups stay contiguous).
  const categoryGroups = React.useMemo(() => {
    const groups: { group: string; groupName: LocalizedString; items: ClientCategory[] }[] = [];
    for (const cat of categories) {
      const last = groups[groups.length - 1];
      if (last && last.group === cat.group) last.items.push(cat);
      else groups.push({ group: cat.group, groupName: cat.groupName, items: [cat] });
    }
    return groups;
  }, [categories]);

  const hasFilters = !!(query || favFilter);
  const favoritedSet = React.useMemo(() => new Set(favoritedCourseIds), [favoritedCourseIds]);

  // Netflix/Coursera-style browse: when NOT filtering, group courses into one
  // horizontal rail per category group. Falls back to the flat grid when there
  // is only one (or zero) populated group — a single rail reads worse than a grid.
  const groupBySlug = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const c of categories) m.set(c.slug, c.group);
    return m;
  }, [categories]);

  const courseSections = React.useMemo(() => {
    if (hasFilters) return null;
    const sections: {
      key: string;
      label: LocalizedString | null;
      items: ClientCourse[];
      firstCategorySlug: string | null;
    }[] = categoryGroups
      .map((g) => ({
        key: g.group,
        label: g.groupName as LocalizedString | null,
        items: courses.filter((c) => c.category && groupBySlug.get(c.category.slug) === g.group),
        firstCategorySlug: g.items[0]?.slug ?? null,
      }))
      .filter((s) => s.items.length > 0);
    const other = courses.filter((c) => !c.category || !groupBySlug.has(c.category.slug));
    if (other.length > 0)
      sections.push({ key: "__other", label: null, items: other, firstCategorySlug: null });
    return sections.length > 1 ? sections : null;
  }, [hasFilters, categoryGroups, courses, groupBySlug]);

  // Filter chips stay pill-shaped (toggle affordance); active = brand pine fill,
  // inactive = soft neutral with a hairline so the row still reads as chips.
  const pillSx = (active: boolean) => ({
    borderRadius: "var(--lh-radius-pill)",
    px: 1,
    py: 2,
    ...(active ? {} : { border: "1px solid", borderColor: "divider" }),
  });

  return (
    <Box
      sx={{
        // Owner-approved exception to tokens.layout.wide (D-129 follow-up):
        // the catalog keeps its extra-spacious 1600px shell.
        maxWidth: 1600,
        mx: "auto",
        px: { xs: 2, md: 6 },
        py: 4,
      }}
    >
      {/* ─── Hero Section ─── */}
      <Box sx={{ mb: 5 }}>
        <Box
          sx={(theme) => {
            const p = (theme.vars || theme).palette;
            return {
              borderRadius: "var(--lh-radius-md)",
              p: { xs: 3, md: 5 },
              position: "relative",
              overflow: "hidden",
              border: "1px solid",
              borderColor: "divider",
              background: "var(--lh-hero-gradient)",
              // Ambient light blooms — the hero's one signature flourish, warm
              // and soft rather than a hard illustration (keeps the "Nhà Nhỏ"
              // restraint while reading as more than a flat gradient wash).
              "&::before": {
                content: '""',
                position: "absolute",
                top: -90,
                right: -70,
                width: 280,
                height: 280,
                borderRadius: "50%",
                background: `radial-gradient(circle, rgba(${p.primary.mainChannel} / 0.22) 0%, rgba(${p.primary.mainChannel} / 0) 72%)`,
                pointerEvents: "none",
              },
              "&::after": {
                content: '""',
                position: "absolute",
                bottom: -120,
                left: -80,
                width: 340,
                height: 340,
                borderRadius: "50%",
                background: `radial-gradient(circle, rgba(${p.secondary.mainChannel} / 0.16) 0%, rgba(${p.secondary.mainChannel} / 0) 72%)`,
                pointerEvents: "none",
              },
            };
          }}
        >
          <Box
            sx={{
              position: "relative",
              zIndex: 1,
              display: "grid",
              gridTemplateColumns:
                activeEnrollment && activeProgress ? { xs: "1fr", md: "1.2fr 0.8fr" } : "1fr",
              gap: 4,
              alignItems: "center",
            }}
          >
            {activeEnrollment && activeProgress ? (
              // In-Progress Course Layout
              <>
                <Box sx={{ width: "100%" }}>
                  <Typography
                    variant="caption"
                    color="primary.main"
                    sx={{
                      mb: 1.5,
                      display: "block",
                      textTransform: "uppercase",
                      fontWeight: 800,
                      fontSize: "0.7rem",
                      letterSpacing: "0.09em",
                    }}
                  >
                    {t("courses.index.welcomeBack")}
                  </Typography>
                  <Typography
                    variant="h2"
                    sx={{ mb: 1.5, fontSize: { xs: "1.75rem", md: "2.5rem" } }}
                  >
                    {dbUserName ? dbUserName : t("courses.index.welcomeBack")}
                  </Typography>
                  <Typography
                    variant="subtitle1"
                    color="text.secondary"
                    sx={{ mb: 3, maxWidth: 500 }}
                  >
                    {t("courses.index.inProgressSubtitle")}
                  </Typography>

                  {/* Search Input */}
                  <Box
                    component="form"
                    action="/courses"
                    method="GET"
                    role="search"
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      height: 44,
                      px: 2,
                      borderRadius: "var(--lh-radius-xs)",
                      border: "1px solid",
                      borderColor: (theme) => theme.palette.divider,
                      backgroundColor: "var(--lh-overlay-faint)",
                      width: "100%",
                      maxWidth: 400,
                    }}
                  >
                    <SearchIcon size={20} sx={{ color: "text.secondary", mr: 1 }} />
                    <input
                      id="catalog-search-active"
                      name="q"
                      aria-label={t("courses.index.catalogSearchPlaceholder")}
                      defaultValue={query}
                      placeholder={t("courses.index.catalogSearchPlaceholder")}
                      style={{
                        border: 0,
                        background: "transparent",
                        outline: "none",
                        width: "100%",
                        fontSize: "0.9rem",
                        fontFamily: "var(--font-body)",
                        color: "inherit",
                      }}
                    />
                  </Box>
                </Box>

                {/* Resume Course Card */}
                <Box sx={{ width: "100%" }}>
                  <Card
                    elevation={2}
                    sx={{
                      borderRadius: "var(--lh-radius-md)",
                      border: "1px solid",
                      borderColor: "primary.main",
                      bgcolor: "var(--lh-card-glass)",
                    }}
                  >
                    <CardContent sx={{ p: 3 }}>
                      <Stack direction="row" spacing={1.5} sx={{ mb: 2, alignItems: "center" }}>
                        <Avatar sx={{ bgcolor: "primary.main", width: 32, height: 32 }}>
                          <GraduationCapIcon size={18} />
                        </Avatar>
                        <Typography variant="h6" sx={{ fontSize: "0.95rem" }}>
                          {resolveLocale(activeEnrollment.course.category?.name, locale) ||
                            t("courses.index.title")}
                        </Typography>
                      </Stack>
                      <Typography variant="h4" sx={{ mb: 2, fontSize: "1.25rem", fontWeight: 700 }}>
                        {activeEnrollment.course.title}
                      </Typography>

                      <Stack sx={{ mb: 3 }}>
                        <Stack direction="row" sx={{ mb: 1, justifyContent: "space-between" }}>
                          <Typography variant="caption" color="text.secondary">
                            {t("courses.player.progressCount", {
                              completed: activeProgress.completed,
                              total: activeProgress.total,
                            })}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="primary.main"
                            sx={{ fontWeight: 700 }}
                          >
                            {activeProgress.percent}%
                          </Typography>
                        </Stack>
                        <LinearProgress
                          variant="determinate"
                          value={activeProgress.percent}
                          sx={{
                            height: 6,
                            borderRadius: 3,
                            bgcolor: "var(--lh-track)",
                            "& .MuiLinearProgress-bar": {
                              borderRadius: 3,
                            },
                          }}
                        />
                      </Stack>

                      <ModernButton
                        component={Link}
                        href={`/courses/${activeEnrollment.course.slug}/learn${
                          activeEnrollment.lastLessonId
                            ? `?lesson=${activeEnrollment.lastLessonId}`
                            : ""
                        }`}
                        fullWidth
                        withArrow
                        sx={{ py: 1.2 }}
                      >
                        {t("courses.index.resumeLearning")}
                      </ModernButton>
                    </CardContent>
                  </Card>
                </Box>
              </>
            ) : (
              // Standard Inspirational Layout
              <Box sx={{ width: "100%" }}>
                <Box sx={{ maxWidth: 700 }}>
                  <Typography variant="h1" sx={{ mb: 2, fontSize: { xs: "2rem", md: "3.25rem" } }}>
                    {t("courses.index.heroTitle")}
                  </Typography>
                  <Typography variant="subtitle1" color="text.secondary" sx={{ mb: 3 }}>
                    {t("courses.index.heroSubtitle")}
                  </Typography>

                  {/* Search Input */}
                  <Box
                    component="form"
                    action="/courses"
                    method="GET"
                    role="search"
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      height: 52,
                      px: 2,
                      borderRadius: "var(--lh-radius-sm)",
                      border: "1px solid",
                      borderColor: "divider",
                      backgroundColor: "var(--lh-overlay-faint)",
                      width: "100%",
                      maxWidth: 640,
                      mb: 2,
                    }}
                  >
                    <SearchIcon
                      size={20}
                      sx={{ color: "text.secondary", mr: 1.5, flexShrink: 0 }}
                    />
                    <input
                      id="catalog-search-standard"
                      name="q"
                      aria-label={t("courses.index.catalogSearchPlaceholder")}
                      defaultValue={query}
                      placeholder={t("courses.index.catalogSearchPlaceholder")}
                      style={{
                        border: 0,
                        background: "transparent",
                        outline: "none",
                        width: "100%",
                        fontSize: "0.95rem",
                        fontFamily: "var(--font-body)",
                        color: "inherit",
                      }}
                    />
                  </Box>

                  {/* Level Chips Row */}
                  <Box
                    role="group"
                    aria-label={t("courses.index.levelGroupLabel")}
                    sx={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 1,
                      alignItems: "center",
                    }}
                  >
                    <Link href="/courses" style={{ textDecoration: "none" }}>
                      <ModernChip
                        tone="son"
                        label={t("courses.index.catalogLevels.MOI_CAP")}
                        sx={{ minHeight: 36, px: 0.5, fontWeight: 600 }}
                      />
                    </Link>
                    {COURSE_LEVELS.filter((l) => l !== "MOI_CAP").map((level) => (
                      <Link
                        key={level}
                        href={levelBrowseHref(level)}
                        style={{ textDecoration: "none" }}
                      >
                        <ModernChip
                          tone="neutral"
                          label={t(`courses.index.catalogLevels.${level}`)}
                          sx={{ minHeight: 36, px: 0.5 }}
                        />
                      </Link>
                    ))}
                  </Box>
                </Box>
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      {isSignedIn && (
        <Stack sx={{ mb: 4, gap: 2 }}>
          {/* Yêu thích — chỉ cho người đã đăng nhập; server lọc qua ?fav=1 (D-87).
              Đây là chế độ xem CÁ NHÂN, không phải taxonomy, nên nó ở lại sau khi
              hàng chip lĩnh vực/cấp độ được gỡ. */}
          <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, alignItems: "center" }}>
            <Link href={buildFilterLink({ fav: !favFilter })} style={{ textDecoration: "none" }}>
              <ModernChip
                tone={favFilter ? "son" : "neutral"}
                icon={<HeartIcon size={15} />}
                label={t("courses.index.favFilter")}
                clickable
                sx={pillSx(favFilter)}
              />
            </Link>
          </Stack>
        </Stack>
      )}

      {/* ─── Result Header / Meta info ─── */}
      {hasFilters && (
        <Stack
          direction="row"
          sx={{ mb: 3, justifyContent: "space-between", alignItems: "center" }}
        >
          <Typography variant="body2" color="text.secondary">
            {t("courses.index.foundCount", { count: courses.length })}
          </Typography>
          <ModernButton
            component={Link}
            href="/courses"
            buttonVariant="ghost"
            size="small"
            sx={{ color: "text.secondary" }}
          >
            {t("courses.index.clearFilters")}
          </ModernButton>
        </Stack>
      )}

      {/* ─── Courses: group rails (browse) or flat grid (filtered/single group) ─── */}
      {courses.length === 0 ? (
        <ModernEmptyState
          icon={<GraduationCapIcon size={32} />}
          title={t("courses.index.noCoursesFound")}
          description={t("courses.index.noResultsHint")}
          action={
            <ModernButton component={Link} href="/courses" buttonVariant="secondary">
              {t("courses.index.clearFilters")}
            </ModernButton>
          }
        />
      ) : courseSections ? (
        <Stack sx={{ gap: 5 }}>
          <Typography
            variant="caption"
            sx={{
              letterSpacing: "0.09em",
              textTransform: "uppercase",
              color: "primary.main",
              fontWeight: 800,
              mb: -3,
            }}
          >
            {t("courses.index.browseByGroup")}
          </Typography>
          {courseSections.map((sec) => (
            <Box key={sec.key} component="section">
              <Stack
                direction="row"
                sx={{
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  mb: 2,
                  flexWrap: "wrap",
                  gap: 1.5,
                }}
              >
                <Typography variant="h4" component="h2" sx={{ fontWeight: 700 }}>
                  {sec.label ? resolveLocale(sec.label, locale) : t("courses.index.otherGroup")}
                </Typography>
                <Typography
                  component={Link}
                  href={
                    sec.firstCategorySlug ? categoryBrowseHref(sec.firstCategorySlug) : "/courses"
                  }
                  variant="body2"
                  sx={{
                    color: "text.secondary",
                    textDecoration: "none",
                    fontWeight: 600,
                    "&:hover": { color: "primary.main", textDecoration: "underline" },
                  }}
                >
                  {t("courses.index.viewAllGroupCount", { count: sec.items.length })}
                </Typography>
              </Stack>
              <Box
                sx={{
                  display: "flex",
                  gap: 2.5,
                  overflowX: "auto",
                  pb: 1.5,
                  scrollSnapType: "x proximity",
                  "&::-webkit-scrollbar": { height: 8 },
                  "&::-webkit-scrollbar-thumb": {
                    backgroundColor: "var(--lh-track)",
                    borderRadius: 4,
                  },
                }}
              >
                {sec.items.map((course) => (
                  <Box
                    key={course.id}
                    sx={{
                      width: { xs: 240, sm: 280, md: 320 },
                      flexShrink: 0,
                      scrollSnapAlign: "start",
                    }}
                  >
                    <CourseCard
                      course={course}
                      progress={getCourseProgress(course.modules)}
                      levelLabel={levelLabel}
                      favorited={favoritedSet.has(course.id)}
                      canFavorite={isSignedIn}
                    />
                  </Box>
                ))}
              </Box>
            </Box>
          ))}
        </Stack>
      ) : (
        <Box
          sx={{
            display: "grid",
            gap: 3.5,
            gridTemplateColumns: {
              xs: "1fr",
              sm: "1fr 1fr",
              md: "1fr 1fr 1fr",
              lg: "1fr 1fr 1fr 1fr",
            },
          }}
        >
          {courses.map((course) => (
            <Box key={course.id}>
              <CourseCard
                course={course}
                progress={getCourseProgress(course.modules)}
                levelLabel={levelLabel}
                favorited={favoritedSet.has(course.id)}
                canFavorite={isSignedIn}
              />
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
