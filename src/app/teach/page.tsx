import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { Box, Stack, Typography } from "@mui/material";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import ModernPagination from "@/components/ModernPagination";
import ModernPanel from "@/components/ModernPanel";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import StatStrip, { Stat } from "@/components/StatStrip";
import { BookIcon, GlobeIcon, UsersIcon } from "@/components/icons";
import type { LocalizedString } from "@/utils/resolve-locale";
import CreateCourseButton from "./components/CreateCourseButton";
import TeachCourseCard from "./components/TeachCourseCard";
import TeachCoursesToolbar from "./TeachCoursesToolbar";
import { buildTeachCoursesWhere } from "./build-where";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 10;

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.dashboard.title");
}

// Search + filters + pagination are server-side and URL-driven (design system
// §7.2 / D-87): `q` filters by title/slug, filter groups narrow the list, `page`
// slices in Prisma.
export default async function TeachDashboard({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    visibility?: string;
    level?: string;
    category?: string;
    page?: string;
  }>;
}) {
  const user = await getCurrentUser();
  const t = await getT();

  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const visibility = sp.visibility ?? "";
  const level = sp.level ?? "";
  const category = sp.category ?? "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  // Layout guard guarantees a teacher/admin; admins see all courses.
  // Teachers see owned + ACCEPTED co-teach courses (D-139).
  const ownerScope: Prisma.CourseWhereInput =
    user?.role === "admin"
      ? {}
      : {
          OR: [
            { ownerId: user?.id },
            { teachers: { some: { userId: user?.id, status: "ACCEPTED" } } },
          ],
        };
  const where = buildTeachCoursesWhere({ ownerScope, q, visibility, level, category });

  const [courses, total, courseCount, studentCount, publicCount, categories] = await Promise.all([
    prisma.course.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        title: true,
        slug: true,
        visibility: true,
        coverImage: true,
        updatedAt: true,
        ownerId: true,
        _count: { select: { enrollments: true, modules: true } },
      },
    }),
    prisma.course.count({ where }),
    prisma.course.count({ where: ownerScope }),
    prisma.enrollment.count({ where: { course: ownerScope } }),
    prisma.course.count({ where: { ...ownerScope, visibility: "PUBLIC" } }),
    prisma.category.findMany({
      select: { id: true, name: true },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  const pageParams: Record<string, string> = {
    ...(q ? { q } : {}),
    ...(visibility ? { visibility } : {}),
    ...(level ? { level } : {}),
    ...(category ? { category } : {}),
  };

  return (
    <PageContainer tier="wide">
      <PageHeader
        eyebrow={t("teach.dashboard.eyebrow")}
        title={t("teach.dashboard.title")}
        subtitle={t("teach.dashboard.subtitle")}
        action={<CreateCourseButton />}
      />

      {/* Teaching at a glance. */}
      <StatStrip>
        <Stat
          icon={<BookIcon size={20} />}
          value={courseCount}
          label={t("teach.dashboard.stats.courses")}
          palette="primary"
        />
        <Stat
          icon={<UsersIcon size={20} />}
          value={studentCount}
          label={t("teach.dashboard.stats.students")}
          palette="info"
        />
        <Stat
          icon={<GlobeIcon size={20} />}
          value={publicCount}
          label={t("teach.dashboard.stats.published")}
          palette="success"
        />
      </StatStrip>

      <ModernPanel
        title={t("teach.dashboard.listTitle")}
        count={total || undefined}
        toolbar={
          <TeachCoursesToolbar
            initialQuery={q}
            initialVisibility={visibility}
            initialLevel={level}
            initialCategory={category}
            categories={categories.map((c) => ({
              id: c.id,
              name: c.name as LocalizedString | string,
            }))}
          />
        }
      >
        {courses.length === 0 ? (
          <Typography variant="body1" color="text.secondary">
            {q || visibility || level || category
              ? t("teach.dashboard.noResults")
              : t("teach.dashboard.empty")}
          </Typography>
        ) : (
          <Stack spacing={2}>
            {courses.map((course) => (
              <TeachCourseCard
                key={course.id}
                course={{
                  id: course.id,
                  title: course.title,
                  slug: course.slug,
                  visibility: course.visibility,
                  coverImage: course.coverImage,
                  updatedAt: course.updatedAt.toISOString(),
                  students: course._count.enrollments,
                  modules: course._count.modules,
                  ownerId: course.ownerId,
                }}
              />
            ))}
          </Stack>
        )}

        <Box sx={{ mt: 2 }}>
          <ModernPagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            basePath="/teach"
            params={pageParams}
          />
        </Box>
      </ModernPanel>
    </PageContainer>
  );
}
