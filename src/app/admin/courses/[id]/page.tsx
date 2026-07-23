import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getT } from "@/i18n/server";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import CourseProgressPanel, { type Learner, type LessonLite } from "./CourseProgressPanel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function generateMetadata$inner({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const course = await getTenantDb().course.findUnique({
    where: { id },
    select: { title: true },
  });
  if (!course) return {};
  return pageTitleFromLabel(course.title);
}

// Admin course progress: who is learning this course and how far along, with
// per-lesson / per-course progress resets. Data is read here (RSC, admin-guarded
// by the layout); mutations go through /api/admin/courses/[id]/reset-progress.
async function AdminCourseProgressPage$inner({ params }: Params) {
  const { id } = await params;
  const t = await getT();

  const course = await getTenantDb().course.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      slug: true,
      modules: {
        orderBy: { sortOrder: "asc" },
        select: {
          title: true,
          lessons: {
            orderBy: { sortOrder: "asc" },
            select: { id: true, title: true },
          },
        },
      },
      enrollments: {
        select: {
          userId: true,
          enrolledAt: true,
          user: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });
  if (!course) notFound();

  const progressRows = await getTenantDb().lessonProgress.findMany({
    where: { lesson: { module: { courseId: id } } },
    select: { userId: true, lessonId: true, status: true, score: true },
  });

  // Flatten the module tree into the ordered lesson list shown in the UI.
  const lessons: LessonLite[] = course.modules.flatMap((m) =>
    m.lessons.map((l) => ({ id: l.id, title: l.title, moduleTitle: m.title })),
  );

  // Union of enrolled users + anyone who has progress (defensive — auto-enroll
  // should keep these in sync, but progress without enrollment is still shown).
  const learnerMap = new Map<string, Learner>();
  for (const e of course.enrollments) {
    learnerMap.set(e.userId, {
      id: e.userId,
      name: e.user.name,
      email: e.user.email,
      enrolledAt: e.enrolledAt.toISOString(),
      completed: 0,
      inProgress: 0,
      lessons: {},
    });
  }

  const orphanIds = [
    ...new Set(progressRows.map((p) => p.userId).filter((uid) => !learnerMap.has(uid))),
  ];
  if (orphanIds.length > 0) {
    const orphans = await getTenantDb().user.findMany({
      where: { id: { in: orphanIds } },
      select: { id: true, name: true, email: true },
    });
    for (const u of orphans) {
      learnerMap.set(u.id, {
        id: u.id,
        name: u.name,
        email: u.email,
        enrolledAt: null,
        completed: 0,
        inProgress: 0,
        lessons: {},
      });
    }
  }

  for (const p of progressRows) {
    const learner = learnerMap.get(p.userId);
    if (!learner) continue;
    learner.lessons[p.lessonId] = { status: p.status, score: p.score };
    if (p.status === "COMPLETED") learner.completed += 1;
    else learner.inProgress += 1;
  }

  const learners = [...learnerMap.values()].sort((a, b) => b.completed - a.completed);

  return (
    <PageContainer tier="wide">
      <PageHeader
        breadcrumbs={[
          { label: t("admin.nav.courses"), href: "/admin/courses" },
          { label: course.title },
        ]}
        eyebrow={t("admin.progress.eyebrow")}
        title={course.title}
        subtitle={t("admin.progress.subtitle")}
      />
      <CourseProgressPanel courseId={course.id} lessons={lessons} learners={learners} />
    </PageContainer>
  );
}

export async function generateMetadata(...args: Parameters<typeof generateMetadata$inner>) {
  return runRequestTenant(() => generateMetadata$inner(...args));
}

export default async function AdminCourseProgressPage(
  ...args: Parameters<typeof AdminCourseProgressPage$inner>
) {
  return runRequestTenant(() => AdminCourseProgressPage$inner(...args));
}
