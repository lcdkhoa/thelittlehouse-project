"use client";

import {
  Avatar,
  Box,
  Card,
  CardContent,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import Link from "next/link";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernEmptyState from "@/components/ModernEmptyState";
import ModernFavoriteButton from "@/components/ModernFavoriteButton";
import {
  BookOpenIcon,
  BookIcon,
  StackIcon,
  ClockIcon,
  CheckCircleIcon,
  GraduationCapIcon,
  HeartIcon,
  SearchIcon,
} from "@/components/icons";
import { radius } from "@/styles/brand.config";
import { COURSE_ACCENTS, isCourseAccentKey } from "@/configs/course-accents";
import { useTranslation, useLocale } from "@/contexts/LocaleContext";
import { subjectIcon } from "@/components/icons/subjectIcons";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { computeCourseProgress } from "@/utils/course-progress";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";
import { COURSE_LEVELS } from "@/lib/validation";
import React from "react";

interface ClientModule {
  id: string;
  lessons: {
    id: string;
    optional: boolean;
    estimatedMinutes?: number | null;
  }[];
}

interface ClientCourseOwner {
  name: string;
  image: string | null;
}

interface ClientEnrollment {
  id: string;
  enrolledAt: string;
  lastLessonId: string | null;
}

/** A course's resolved subject category (relation), or null if uncategorized. */
interface ClientCourseCategory {
  slug: string;
  name: LocalizedString;
}

/** A category facet for the filter chips (carries its group for grouped rendering). */
interface ClientCategory {
  slug: string;
  name: LocalizedString;
  group: string;
  groupName: LocalizedString;
  /** Khoá icon môn học (`Category.icon`); null = dùng mặc định theo slug (D-362). */
  icon?: string | null;
}

interface ClientCourse {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImage: string | null;
  coverPosition: string | null;
  category: ClientCourseCategory | null;
  level: string;
  tags: string[];
  accentKey?: string | null;
  visibility: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  owner: ClientCourseOwner | null;
  modules: ClientModule[];
  enrollments?: ClientEnrollment[];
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
  categoryFilter: string;
  levelFilter: string;
  favFilter: boolean;
  isSignedIn: boolean;
  categories: ClientCategory[];
  levels: string[];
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
  categoryFilter,
  levelFilter,
  favFilter,
  isSignedIn,
  categories,
  levels,
  courses,
  activeEnrollment,
  activeProgress,
  completedLessonIds,
  favoritedCourseIds,
}: CoursesIndexClientProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  // Bộ icon theo môn (D-362) — tính năng có phí. Ở catalog không có chủ khoá
  // học nào để giải cổng, nên nó giải trên tier của CHÍNH người đang xem.
  const { allowed: showSubjectIcons } = useFeature(FEATURES.SUBJECT_ICON_PACK);
  const completedLessonIdsSet = React.useMemo(
    () => new Set(completedLessonIds),
    [completedLessonIds],
  );

  const getCourseProgress = (courseModules: { lessons: { id: string; optional: boolean }[] }[]) =>
    computeCourseProgress(courseModules, completedLessonIdsSet);

  // Build a /courses link preserving the other active filters; pass "all" to clear an axis.
  const buildFilterLink = (patch: { category?: string; level?: string; fav?: boolean }) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    const cat = patch.category ?? categoryFilter;
    const lvl = patch.level ?? levelFilter;
    const fav = patch.fav ?? favFilter;
    if (cat && cat !== "all") params.set("category", cat);
    if (lvl && lvl !== "all") params.set("level", lvl);
    if (fav) params.set("fav", "1");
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

  // Only worth showing a level row when learners can actually narrow by it.
  const levelOptions = React.useMemo(
    () => COURSE_LEVELS.filter((l) => levels.includes(l)),
    [levels],
  );

  const hasFilters = !!(query || categoryFilter || levelFilter || favFilter);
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
    const sections: { key: string; label: LocalizedString | null; items: ClientCourse[] }[] =
      categoryGroups
        .map((g) => ({
          key: g.group,
          label: g.groupName as LocalizedString | null,
          items: courses.filter((c) => c.category && groupBySlug.get(c.category.slug) === g.group),
        }))
        .filter((s) => s.items.length > 0);
    const other = courses.filter((c) => !c.category || !groupBySlug.has(c.category.slug));
    if (other.length > 0) sections.push({ key: "__other", label: null, items: other });
    return sections.length > 1 ? sections : null;
  }, [hasFilters, categoryGroups, courses, groupBySlug]);

  // Filter chips stay pill-shaped (toggle affordance); active = brand pine fill,
  // inactive = soft neutral with a hairline so the row still reads as chips.
  const pillSx = (active: boolean) => ({
    borderRadius: "999px",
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
              borderRadius: "20px",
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

                  {/* Mobile Search Input */}
                  <Box
                    component="form"
                    action="/courses"
                    method="GET"
                    sx={{
                      display: { xs: "flex", sm: "none" },
                      alignItems: "center",
                      height: 44,
                      px: 2,
                      borderRadius: "10px",
                      border: "1px solid",
                      borderColor: (theme) => theme.palette.divider,
                      backgroundColor: "var(--lh-overlay-faint)",
                      width: "100%",
                      maxWidth: 400,
                    }}
                  >
                    <SearchIcon size={20} sx={{ color: "text.secondary", mr: 1 }} />
                    <input
                      name="q"
                      defaultValue={query}
                      placeholder={t("courses.index.searchPlaceholder")}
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
                    {categoryFilter && (
                      <input type="hidden" name="category" value={categoryFilter} />
                    )}
                    {levelFilter && <input type="hidden" name="level" value={levelFilter} />}
                  </Box>
                </Box>

                {/* Resume Course Card */}
                <Box sx={{ width: "100%" }}>
                  <Card
                    elevation={2}
                    sx={{
                      borderRadius: "16px",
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
                  <Typography variant="subtitle1" color="text.secondary" sx={{ mb: 4 }}>
                    {t("courses.index.heroSubtitle")}
                  </Typography>

                  {/* Mobile Search Input */}
                  <Box
                    component="form"
                    action="/courses"
                    method="GET"
                    sx={{
                      display: { xs: "flex", sm: "none" },
                      alignItems: "center",
                      height: 48,
                      px: 2,
                      borderRadius: "10px",
                      border: "1px solid",
                      borderColor: (theme) => theme.palette.divider,
                      backgroundColor: "var(--lh-overlay-faint)",
                      width: "100%",
                      maxWidth: 420,
                    }}
                  >
                    <SearchIcon size={20} sx={{ color: "text.secondary", mr: 1 }} />
                    <input
                      name="q"
                      defaultValue={query}
                      placeholder={t("courses.index.searchPlaceholder")}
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
                    {categoryFilter && (
                      <input type="hidden" name="category" value={categoryFilter} />
                    )}
                    {levelFilter && <input type="hidden" name="level" value={levelFilter} />}
                  </Box>
                </Box>
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      {(categories.length > 0 || levelOptions.length > 1 || isSignedIn) && (
        <Stack sx={{ mb: 4, gap: 2 }}>
          {/* Favorites — signed-in only; server-filtered via ?fav=1 (D-87). */}
          {isSignedIn && (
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
          )}
          {/* Subject (lĩnh vực) — grouped chip rows, each group prefixed by its label */}
          {categories.length > 0 && (
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, alignItems: "center" }}>
              <Link href={buildFilterLink({ category: "all" })} style={{ textDecoration: "none" }}>
                <ModernChip
                  tone={!categoryFilter || categoryFilter === "all" ? "brand" : "neutral"}
                  label={t("courses.index.allCategories")}
                  clickable
                  sx={pillSx(!categoryFilter || categoryFilter === "all")}
                />
              </Link>
              {categoryGroups.map((g) => (
                <Stack
                  key={g.group}
                  direction="row"
                  sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}
                >
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontWeight: 700, ml: 0.5 }}
                  >
                    {resolveLocale(g.groupName, locale)}:
                  </Typography>
                  {g.items.map((cat) => {
                    const active = categoryFilter === cat.slug;
                    return (
                      <Link
                        key={cat.slug}
                        href={buildFilterLink({ category: cat.slug })}
                        style={{ textDecoration: "none" }}
                      >
                        <ModernChip
                          tone={active ? "brand" : "neutral"}
                          icon={
                            showSubjectIcons
                              ? (() => {
                                  const Icon = subjectIcon(cat.slug, cat.icon);
                                  return Icon ? <Icon size={15} /> : undefined;
                                })()
                              : undefined
                          }
                          label={resolveLocale(cat.name, locale)}
                          clickable
                          sx={pillSx(active)}
                        />
                      </Link>
                    );
                  })}
                </Stack>
              ))}
            </Stack>
          )}

          {/* Level (cấp học) — only shown when there is something to narrow by */}
          {levelOptions.length > 1 && (
            <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1.5, alignItems: "center" }}>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{ fontWeight: 700, ml: 0.5 }}
              >
                {t("courses.index.levelLabel")}:
              </Typography>
              <Link href={buildFilterLink({ level: "all" })} style={{ textDecoration: "none" }}>
                <ModernChip
                  tone={!levelFilter || levelFilter === "all" ? "brand" : "neutral"}
                  label={t("courses.index.allLevels")}
                  clickable
                  sx={pillSx(!levelFilter || levelFilter === "all")}
                />
              </Link>
              {levelOptions.map((lvl) => {
                const active = levelFilter === lvl;
                return (
                  <Link
                    key={lvl}
                    href={buildFilterLink({ level: lvl })}
                    style={{ textDecoration: "none" }}
                  >
                    <ModernChip
                      tone={active ? "brand" : "neutral"}
                      label={levelLabel(lvl)}
                      clickable
                      sx={pillSx(active)}
                    />
                  </Link>
                );
              })}
            </Stack>
          )}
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
          icon={<GraduationCapIcon />}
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
            <Box key={sec.key}>
              <Stack direction="row" sx={{ alignItems: "baseline", gap: 1.5, mb: 2 }}>
                <Typography variant="h4">
                  {sec.label ? resolveLocale(sec.label, locale) : t("courses.index.otherGroup")}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                  {t("courses.index.groupCount", { n: sec.items.length })}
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

/** One course tile — shared by the flat grid and the horizontal group rails. */
function CourseCard({
  course,
  progress,
  levelLabel,
  favorited = false,
  canFavorite = false,
}: {
  course: ClientCourse;
  progress: { total: number; completed: number; percent: number };
  levelLabel: (lvl: string) => string;
  favorited?: boolean;
  canFavorite?: boolean;
}) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const enrollment = course.enrollments?.[0];
  const totalMinutes = course.modules.reduce(
    (total, m) => total + m.lessons.reduce((sum, l) => sum + (l.estimatedMinutes || 0), 0),
    0,
  );

  // Resolved once: it's both the chip label and the tooltip that recovers the
  // full name when the chip truncates.
  const categoryName = course.category ? resolveLocale(course.category.name, locale) : "";

  // Every course carries a status chip, public included. The two exceptional
  // states get a color; "public" is the unremarkable one and takes the neutral
  // tone, so a catalog of public courses stays quiet and a draft still jumps
  // out at the teacher scanning for it.
  const visChip =
    course.visibility === "DRAFT"
      ? { tone: "warning" as const, label: t("courses.visibility.draft") }
      : course.visibility === "PRIVATE"
        ? { tone: "info" as const, label: t("courses.visibility.private") }
        : { tone: "neutral" as const, label: t("courses.visibility.public") };

  // MOI_CAP ("all levels") says nothing worth a chip.
  const showLevel = Boolean(course.level) && course.level !== "MOI_CAP";

  // Teacher-chosen course accent (customize_appearance): a slim top trim so
  // the course carries its color from the catalog into the player.
  const accent = isCourseAccentKey(course.accentKey) ? COURSE_ACCENTS[course.accentKey] : null;

  return (
    <Link
      href={`/courses/${course.slug}`}
      style={{
        textDecoration: "none",
        color: "inherit",
        height: "100%",
        display: "block",
      }}
    >
      <Card
        elevation={1}
        style={accent ? ({ "--card-accent": accent.main } as React.CSSProperties) : undefined}
        sx={{
          borderRadius: `${radius.md}px`,
          overflow: "hidden",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          border: "1px solid",
          borderColor: "divider",
          borderTop: accent ? "3px solid var(--card-accent)" : undefined,
          bgcolor: "background.paper",
          transition: "all 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
          "&:hover": {
            boxShadow: 8,
            transform: "translateY(-4px)",
            borderColor: accent ? "var(--card-accent)" : "primary.main",
            "& .course-cover-image": {
              transform: "scale(1.05)",
            },
          },
        }}
      >
        {/* Cover image container */}
        <Box sx={{ overflow: "hidden", position: "relative", aspectRatio: "16/9" }}>
          {course.coverImage ? (
            <Box
              className="course-cover-image"
              sx={{
                width: "100%",
                height: "100%",
                backgroundImage: `url(${course.coverImage})`,
                backgroundSize: "cover",
                backgroundPosition: course.coverPosition ?? "center",
                transition: "transform 0.5s ease",
              }}
            />
          ) : (
            <Box
              className="course-cover-image"
              sx={{
                width: "100%",
                height: "100%",
                background: "var(--lh-media-gradient)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "primary.main",
                transition: "transform 0.5s ease",
              }}
            >
              <BookOpenIcon size={44} sx={{ opacity: 0.5 }} />
            </Box>
          )}

          {/* The cover carries two overlay tracks, top and bottom, built the
              same way: a shrinkable descriptor on the left, a fixed-width item
              pinned right by `ml:auto` + `flexShrink:0`. Letting flex do the
              arithmetic — rather than reserving a guessed pixel gutter — is
              what keeps the left item from running over the right one at every
              card width (rails are 240/280/320) and in every combination.
              Chips are data, the round button is the action; the shapes say
              which is which, so the two never share a corner.

              Box + gap rather than Stack + spacing on purpose: Stack defaults
              to useFlexGap:false, which implements spacing by writing
              margin-left onto every child through a higher-specificity
              selector (`createStack.js` — "relies on each child to give up
              control of the margin"). That silently overwrites the `ml: auto`
              these tracks depend on, leaving the right-hand member merely
              adjacent to its neighbour instead of pinned to the edge. */}
          <Box
            sx={{
              position: "absolute",
              top: 8,
              left: 12,
              right: 8,
              display: "flex",
              gap: 1,
              alignItems: "center",
            }}
          >
            {course.category && (
              <Tooltip title={categoryName}>
                {/* Span slot because ModernChip doesn't forward a ref (same
                    wrapper pattern as CoTeachersManager/QuizEditor). Both
                    minWidth:0 are load-bearing and neither substitutes for the
                    other: the slot's lets it shrink inside the row, the chip's
                    lets it shrink inside the slot. Without the second one the
                    chip is a flex item with min-width:auto — the content size —
                    and min-width beats max-width, so MUI's own maxWidth:100% on
                    the Chip root would never bite and the chip would spill over
                    the status badge. */}
                <Box component="span" sx={{ display: "flex", minWidth: 0 }}>
                  <ModernChip
                    tone="brand"
                    label={categoryName}
                    sx={{ fontSize: "0.75rem", minWidth: 0 }}
                  />
                </Box>
              </Tooltip>
            )}
            <ModernChip
              tone={visChip.tone}
              label={visChip.label}
              // A tone's own 14–16%-opacity wash is built for a white card, not
              // for a cover photo — over a busy image the artwork reads straight
              // through it. Solid surface instead; the tone still supplies the
              // (ramp-700) text color, so straw vs lake still tells draft from
              // private at a glance.
              sx={{
                ml: "auto",
                flexShrink: 0,
                fontSize: "0.75rem",
                bgcolor: "var(--lh-card-glass)",
                boxShadow: 1,
              }}
            />
          </Box>

          {(showLevel || canFavorite) && (
            <Box
              sx={{
                position: "absolute",
                bottom: 8,
                left: 12,
                right: 8,
                display: "flex",
                gap: 1,
                alignItems: "center",
              }}
            >
              {showLevel && (
                <ModernChip
                  tone="neutral"
                  label={levelLabel(course.level)}
                  // Reads as a caption to the title just below it. `boxShadow`
                  // replaces a `backdropFilter: blur(4px)` that never did
                  // anything: --lh-card-glass is solid #FFFFFF (semantic.ts
                  // calls it "Solid card surface"), so there was nothing behind
                  // the chip to blur — a white chip over a bright cover needs a
                  // real edge instead.
                  sx={{
                    minWidth: 0,
                    fontSize: "0.75rem",
                    bgcolor: "var(--lh-card-glass)",
                    color: "text.primary",
                    boxShadow: 1,
                  }}
                />
              )}
              {canFavorite && (
                <Box sx={{ ml: "auto", flexShrink: 0, display: "flex" }}>
                  <ModernFavoriteButton
                    courseId={course.id}
                    initialFavorited={favorited}
                    sx={{
                      bgcolor: "rgba(0,0,0,0.35)",
                      color: "common.white",
                      backdropFilter: "blur(4px)",
                      "&:hover": { bgcolor: "rgba(0,0,0,0.5)" },
                    }}
                  />
                </Box>
              )}
            </Box>
          )}
        </Box>

        <CardContent sx={{ p: 2.5, flexGrow: 1, display: "flex", flexDirection: "column" }}>
          {/* Course Title */}
          <Typography
            variant="h5"
            sx={{
              mb: 1,
              fontSize: "1.1rem",
              fontWeight: 700,
              lineHeight: 1.4,
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              height: "3.08rem", // strict line height for grid alignment
            }}
          >
            {course.title}
          </Typography>

          {/* Course Excerpt */}
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{
              mb: 1.5,
              fontSize: "0.85rem",
              display: "-webkit-box",
              WebkitLineClamp: 2,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
              height: "2.6rem", // strict line height for grid alignment
            }}
          >
            {course.excerpt}
          </Typography>

          {/* Instructor */}
          {course.owner && (
            <Stack
              direction="row"
              spacing={0.75}
              sx={{ alignItems: "center", mb: 1.5, minWidth: 0 }}
            >
              <Avatar
                src={course.owner.image ?? undefined}
                sx={{ width: 20, height: 20, fontSize: "0.65rem" }}
              >
                {course.owner.name?.trim().charAt(0).toUpperCase()}
              </Avatar>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{
                  fontWeight: 600,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {course.owner.name}
              </Typography>
            </Stack>
          )}

          <Box sx={{ mt: "auto" }}>
            {/* Modules/Lessons count & Instructor */}
            <Stack
              direction="row"
              sx={{
                mb: enrollment ? 2 : 0,
                pt: 1.5,
                borderTop: "1px solid",
                borderColor: "var(--lh-hairline)",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                <Stack
                  direction="row"
                  spacing={0.5}
                  sx={{ alignItems: "center", color: "text.secondary" }}
                >
                  <StackIcon size={16} />
                  <Typography variant="caption">
                    {t("courses.index.modulesCount", { n: course.modules.length })}
                  </Typography>
                </Stack>
                <Stack
                  direction="row"
                  spacing={0.5}
                  sx={{ alignItems: "center", color: "text.secondary" }}
                >
                  <BookIcon size={16} />
                  <Typography variant="caption">
                    {t("courses.index.lessonsCount", { n: progress.total })}
                  </Typography>
                </Stack>
              </Stack>

              <Stack
                direction="row"
                spacing={0.5}
                sx={{ alignItems: "center", color: "text.secondary" }}
              >
                <ClockIcon size={16} />
                <Typography variant="caption">
                  {t("courses.player.minutes", { n: totalMinutes })}
                </Typography>
              </Stack>
            </Stack>

            {/* Progress Bar (Enrolled States) */}
            {enrollment && (
              <Box
                sx={{
                  pt: 1.5,
                  borderTop: "1px solid",
                  borderColor: "var(--lh-hairline)",
                }}
              >
                {progress.percent === 100 ? (
                  <Stack
                    direction="row"
                    spacing={0.75}
                    sx={{ alignItems: "center", color: "success.main" }}
                  >
                    <CheckCircleIcon size={16} />
                    <Typography variant="caption" sx={{ fontWeight: 700 }}>
                      {t("courses.index.completed")}
                    </Typography>
                  </Stack>
                ) : (
                  <Stack sx={{ width: "100%" }}>
                    <Stack direction="row" sx={{ mb: 0.5, justifyContent: "space-between" }}>
                      <Typography variant="caption" color="primary.main" sx={{ fontWeight: 600 }}>
                        {t("courses.index.enrolled")}
                      </Typography>
                      <Typography variant="caption" color="primary.main" sx={{ fontWeight: 700 }}>
                        {progress.percent}%
                      </Typography>
                    </Stack>
                    <LinearProgress
                      variant="determinate"
                      value={progress.percent}
                      sx={{
                        height: 4,
                        borderRadius: 2,
                        bgcolor: "var(--lh-track)",
                      }}
                    />
                  </Stack>
                )}
              </Box>
            )}
          </Box>
        </CardContent>
      </Card>
    </Link>
  );
}
