import type { Metadata } from "next";
import { Prisma } from "@prisma/client";
import {
  Box,
  LinearProgress,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { getCurrentUser } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import ModernPagination from "@/components/ModernPagination";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import StudentsToolbar from "./components/StudentsToolbar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 5;

type SearchParams = Promise<{ q?: string; course?: string; page?: string }>;

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.students.title");
}

// Teacher student roster — server-side search + filter + pagination (the list
// standard, docs/design_philosophy.md §7.2). PRIVACY: a teacher only ever sees
// enrollments/progress for courses they OWN; every query is scoped by the
// course owner and progress is read only for lessons inside those courses, so a
// learner's activity in another teacher's course can never leak. Admins see all
// (consistent with the teach dashboard).
export default async function TeachStudentsPage({ searchParams }: { searchParams: SearchParams }) {
  const user = await getCurrentUser();
  const t = await getT();

  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const courseFilter = sp.course ?? "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  // Owner scope shared by the filter options and the roster query.
  const ownerScope: Prisma.CourseWhereInput = user?.role === "admin" ? {} : { ownerId: user?.id };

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
    prisma.enrollment.count({ where }),
  ]);

  // Completed lessons for just this page's learners, scoped to their courses.
  const userIds = [...new Set(enrollments.map((e) => e.user.id))];
  const pageCourseIds = [...new Set(enrollments.map((e) => e.course.id))];
  const completedRows = userIds.length
    ? await prisma.lessonProgress.findMany({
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
      <StudentsToolbar
        initialQuery={q}
        initialCourse={courseFilter || "all"}
        courses={courseOptions}
      />

      <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, overflowX: "auto" }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t("teach.students.colStudent")}</TableCell>
              <TableCell>{t("teach.students.colCourse")}</TableCell>
              <TableCell>{t("teach.students.colCurrent")}</TableCell>
              <TableCell sx={{ minWidth: 180 }}>{t("teach.students.colProgress")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4}>
                  <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
                    {t("teach.students.empty")}
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => {
                const pct = r.total > 0 ? Math.round((r.completed / r.total) * 100) : 0;
                return (
                  <TableRow key={r.id} hover>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {r.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {r.email}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{r.courseTitle}</Typography>
                    </TableCell>
                    <TableCell>
                      <Typography
                        variant="body2"
                        color={r.currentLesson ? "text.primary" : "text.secondary"}
                      >
                        {r.currentLesson ?? t("teach.students.notStarted")}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" sx={{ alignItems: "center", gap: 1 }}>
                        <LinearProgress
                          variant="determinate"
                          value={pct}
                          sx={{ flex: 1, height: 6, borderRadius: 3 }}
                        />
                        <Typography variant="caption" color="text.secondary" sx={{ minWidth: 56 }}>
                          {r.completed}/{r.total}
                        </Typography>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Box>

      <Box sx={{ mt: 2 }}>
        <ModernPagination
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          basePath="/teach/students"
          params={pageParams}
        />
      </Box>
    </PageContainer>
  );
}
