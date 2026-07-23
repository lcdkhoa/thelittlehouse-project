import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { Box, Stack, Typography } from "@mui/material";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import ModernPagination from "@/components/ModernPagination";
import ModernPanel from "@/components/ModernPanel";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import StatStrip, { Stat } from "@/components/StatStrip";
import { BookIcon, GlobeIcon, SearchIcon, UsersIcon } from "@/components/icons";
import { tokens } from "@/styles/color";
import CreateCourseButton from "./components/CreateCourseButton";
import TeachCourseCard from "./components/TeachCourseCard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 10;

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("teach.dashboard.title");
}

// Search + pagination are server-side and URL-driven (design system §7.2 /
// D-87): `q` filters by title/slug, `page` slices in Prisma.
async function TeachDashboard$inner({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const user = await getCurrentUser();
  const t = await getT();

  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  // Layout guard guarantees a teacher/admin; admins see all courses.
  const ownerScope: Prisma.CourseWhereInput =
    user?.role === "admin"
      ? {}
      : {
          OR: [
            { ownerId: user?.id },
            { teachers: { some: { userId: user?.id, status: "ACCEPTED" } } },
          ],
        };
  const where: Prisma.CourseWhereInput = {
    ...ownerScope,
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { slug: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [courses, total, courseCount, studentCount, publicCount] = await Promise.all([
    getTenantDb().course.findMany({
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
    getTenantDb().course.count({ where }),
    getTenantDb().course.count({ where: ownerScope }),
    getTenantDb().enrollment.count({ where: { course: ownerScope } }),
    getTenantDb().course.count({ where: { ...ownerScope, visibility: "PUBLIC" } }),
  ]);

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
          /* Server-side search (GET form) — no client-side filtering. */
          <Box
            component="form"
            action="/teach"
            method="GET"
            sx={{
              display: "flex",
              alignItems: "center",
              height: 44,
              px: 2,
              maxWidth: 420,
              borderRadius: `${tokens.radius.sm}px`,
              border: "1px solid",
              borderColor: "divider",
              backgroundColor: "var(--lh-overlay-faint)",
              "&:focus-within": { borderColor: "primary.main" },
            }}
          >
            <SearchIcon size={20} sx={{ color: "text.secondary", mr: 1 }} />
            <input
              name="q"
              defaultValue={q}
              placeholder={t("teach.dashboard.searchPlaceholder")}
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
        }
      >
        {courses.length === 0 ? (
          <Typography variant="body1" color="text.secondary">
            {q ? t("teach.dashboard.noResults") : t("teach.dashboard.empty")}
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
            params={q ? { q } : {}}
          />
        </Box>
      </ModernPanel>
    </PageContainer>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function TeachDashboard(...args: Parameters<typeof TeachDashboard$inner>) {
  return runRequestTenant(() => TeachDashboard$inner(...args));
}
