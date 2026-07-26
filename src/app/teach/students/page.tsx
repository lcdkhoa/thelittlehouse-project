import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { getCourseProgress } from "@/lib/course-progress";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import ModernPanel from "@/components/ModernPanel";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import StudentsToolbar from "./components/StudentsToolbar";
import StudentsTable from "./components/StudentsTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 5;

type SearchParams = Promise<{ q?: string; course?: string; page?: string }>;

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.students.title");
}

// Teacher student roster — server-side search + filter + pagination (the list
// standard, docs/design_philosophy.md §7.2). PRIVACY: a teacher only ever sees
// enrollments/progress for courses they TEACH (own, or co-teach with an ACCEPTED
// invite); every query is scoped by that set and progress is read only for lessons
// inside those courses, so a learner's activity in another teacher's course can
// never leak. Admins see all (consistent with the teach dashboard).
export default async function TeachStudentsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser();
  const t = await getT();

  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const courseFilter = sp.course ?? "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  // Teaching scope shared by the filter options and the roster query. Mirrors the
  // teach dashboard (`teach/page.tsx`): an ACCEPTED co-teacher teaches the course,
  // so they must see its roster too — scoping to `ownerId` alone left them with an
  // empty page while they could still grade the same students' work.
  const ownerScope: Prisma.CourseWhereInput =
    user?.role === "admin"
      ? {}
      : {
          OR: [
            { ownerId: user?.id },
            { teachers: { some: { userId: user?.id, status: "ACCEPTED" } } },
          ],
        };

  const courseOptions = await prisma.course.findMany({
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
    prisma.enrollment.findMany({
      where,
      orderBy: { enrolledAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        lastLessonId: true,
        user: { select: { id: true, name: true, email: true } },
        course: { select: { id: true, title: true } },
      },
    }),
    prisma.enrollment.count({ where }),
  ]);

  // Tiến độ đọc qua lib dùng chung (`src/lib/course-progress.ts`) — cùng một phép
  // đếm với khu quản lý tập trung, không còn bản sao riêng ở trang này. Mỗi khóa
  // chỉ tính cho đúng những học viên có mặt trên trang hiện tại, không kéo cả lớp.
  const usersByCourse = new Map<string, string[]>();
  for (const e of enrollments) {
    usersByCourse.set(e.course.id, [...(usersByCourse.get(e.course.id) ?? []), e.user.id]);
  }
  const progressByCourse = new Map(
    await Promise.all(
      [...usersByCourse.entries()].map(
        async ([cid, uids]) => [cid, await getCourseProgress(cid, uids)] as const,
      ),
    ),
  );

  // Tên bài đang học: đọc riêng vì `lastLessonId` có thể trỏ tới bài bất kỳ trong khóa.
  const pageCourseIds = [...usersByCourse.keys()];
  const lessonTitles = pageCourseIds.length
    ? await prisma.lesson.findMany({
        where: { module: { courseId: { in: pageCourseIds } } },
        select: { id: true, title: true },
      })
    : [];
  const titleById = new Map(lessonTitles.map((l) => [l.id, l.title]));

  const rows = enrollments.map((e) => {
    const prog = progressByCourse.get(e.course.id);
    const mine = prog?.byUser.get(e.user.id);
    return {
      id: e.id,
      userId: e.user.id,
      courseId: e.course.id,
      name: e.user.name?.trim() || e.user.email,
      email: e.user.email,
      courseTitle: e.course.title,
      currentLesson: e.lastLessonId ? (titleById.get(e.lastLessonId) ?? null) : null,
      completed: mine?.completed ?? 0,
      total: prog?.totalLessons ?? 0,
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
