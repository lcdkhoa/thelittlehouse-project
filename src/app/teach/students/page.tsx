import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import ModernPanel from "@/components/ModernPanel";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import StudentsToolbar from "./components/StudentsToolbar";
import StudentsTable from "./components/StudentsTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 5;

type SearchParams = Promise<{ q?: string; course?: string; page?: string }>;

async function generateMetadata$inner(): Promise<Metadata> {
  return pageTitleFromKey("teach.students.title");
}

// Teacher student roster — server-side search + filter + pagination (the list
// standard, docs/design_philosophy.md §7.2). PRIVACY: a teacher only ever sees
// enrollments/progress for courses they OWN; every query is scoped by the
// course owner and progress is read only for lessons inside those courses, so a
// learner's activity in another teacher's course can never leak. Admins see all
// (consistent with the teach dashboard).
async function TeachStudentsPage$inner({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser();
  const t = await getT();

  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const courseFilter = sp.course ?? "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  // Owner scope shared by the filter options and the roster query.
  const ownerScope: Prisma.CourseWhereInput = user?.role === "admin" ? {} : { ownerId: user?.id };

  const courseOptions = await getTenantDb().course.findMany({
    where: ownerScope,
    select: { id: true, title: true },
    orderBy: { updatedAt: "desc" },
  });

  const where: Prisma.EnrollmentWhereInput = {
    course: {
      ...ownerScope,
      ...(courseFilter && courseFilter !== "all" ? { id: courseFilter } : {}),
    },
    ...(q
      ? {
          user: {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
            ],
          },
        }
      : {}),
  };

  const [enrollments, total] = await Promise.all([
    getTenantDb().enrollment.findMany({
      where,
      orderBy: { enrolledAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        lastLessonId: true,
        user: { select: { id: true, name: true, email: true } },
        course: {
          select: {
            id: true,
            title: true,
            modules: {
              orderBy: { sortOrder: "asc" },
              select: {
                lessons: { orderBy: { sortOrder: "asc" }, select: { id: true, title: true } },
              },
            },
          },
        },
      },
    }),
    getTenantDb().enrollment.count({ where }),
  ]);

  // Completed lessons for just this page's learners, scoped to their courses.
  const userIds = [...new Set(enrollments.map((e) => e.user.id))];
  const pageCourseIds = [...new Set(enrollments.map((e) => e.course.id))];
  const completedRows = userIds.length
    ? await getTenantDb().lessonProgress.findMany({
        where: {
          status: "COMPLETED",
          userId: { in: userIds },
          lesson: { module: { courseId: { in: pageCourseIds } } },
        },
        select: { userId: true, lessonId: true },
      })
    : [];
  const completedByUser = new Map<string, Set<string>>();
  for (const r of completedRows) {
    const set = completedByUser.get(r.userId) ?? new Set<string>();
    set.add(r.lessonId);
    completedByUser.set(r.userId, set);
  }

  const rows = enrollments.map((e) => {
    const lessons = e.course.modules.flatMap((m) => m.lessons);
    const titleById = new Map(lessons.map((l) => [l.id, l.title]));
    const done = completedByUser.get(e.user.id);
    return {
      id: e.id,
      userId: e.user.id,
      courseId: e.course.id,
      name: e.user.name?.trim() || e.user.email,
      email: e.user.email,
      courseTitle: e.course.title,
      currentLesson: e.lastLessonId ? (titleById.get(e.lastLessonId) ?? null) : null,
      completed: done ? lessons.filter((l) => done.has(l.id)).length : 0,
      total: lessons.length,
    };
  });

  // Params preserved on every pagination link.
  const pageParams: Record<string, string> = {
    ...(q ? { q } : {}),
    ...(courseFilter && courseFilter !== "all" ? { course: courseFilter } : {}),
  };

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("teach.students.title")} subtitle={t("teach.students.subtitle")} />
      <ModernPanel
        title={t("teach.students.listTitle")}
        count={total || undefined}
        toolbar={
          <StudentsToolbar
            initialQuery={q}
            initialCourse={courseFilter || "all"}
            courses={courseOptions}
          />
        }
        bodyPadding={false}
      >
        <StudentsTable
          rows={rows}
          page={page}
          total={total}
          pageSize={PAGE_SIZE}
          params={pageParams}
          flush
        />
      </ModernPanel>
    </PageContainer>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function TeachStudentsPage(
  ...args: Parameters<typeof TeachStudentsPage$inner>
) {
  return runRequestTenant(() => TeachStudentsPage$inner(...args));
}
