import type { Metadata } from "next";
import { Box, Stack, Typography } from "@mui/material";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { teacherCourseScope } from "@/lib/teacher-hub";
import ModernAppPage from "@/components/ModernAppPage";
import ModernPagination from "@/components/ModernPagination";
import ModernPanel from "@/components/ModernPanel";
import ModernStatStrip, { Stat } from "@/components/ModernStatStrip";
import { BookIcon, GlobeIcon, UsersIcon } from "@/components/icons";
import type { LocalizedString } from "@/utils/resolve-locale";
import CreateCourseButton from "../components/CreateCourseButton";
import TeachCourseCard from "../components/TeachCourseCard";
import TeachCoursesToolbar from "./TeachCoursesToolbar";
import { buildTeachCoursesWhere } from "./build-where";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 10;

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.dashboard.title");
}

export default async function TeachCoursesPage({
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

  if (!user) return null;
  // Layout guard guarantees a teacher/admin; admins see all courses.
  // Teachers see owned + ACCEPTED co-teach courses (D-139).
  const ownerScope = teacherCourseScope(user);
  const where = buildTeachCoursesWhere({ ownerScope, q, visibility, level, category });

  const [courses, total, courseCount, studentCount, publicCount, categories] = await Promise.all([
    prisma.course.findMany({
      where,
      orderBy: [{ contentUpdatedAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        title: true,
        slug: true,
        visibility: true,
        coverImage: true,
        contentUpdatedAt: true,
        contentUpdatedBy: { select: { id: true, name: true } },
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
    <ModernAppPage
      title={t("teach.dashboard.title")}
      description={t("teach.dashboard.subtitle")}
      actions={<CreateCourseButton />}
    >
      {/* Teaching at a glance. */}
      <ModernStatStrip>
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
      </ModernStatStrip>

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
                viewerId={user.id}
                course={{
                  id: course.id,
                  title: course.title,
                  slug: course.slug,
                  visibility: course.visibility,
                  coverImage: course.coverImage,
                  lastEdited: {
                    at: (course.contentUpdatedAt ?? course.updatedAt).toISOString(),
                    by: course.contentUpdatedBy
                      ? { id: course.contentUpdatedBy.id, name: course.contentUpdatedBy.name }
                      : null,
                  },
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
            basePath="/teach/courses"
            params={pageParams}
          />
        </Box>
      </ModernPanel>
    </ModernAppPage>
  );
}
