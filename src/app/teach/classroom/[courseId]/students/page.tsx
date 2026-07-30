import { getCourseProgress } from "@/lib/course-progress";
import { buildGradebook } from "@/lib/gradebook";
import { getCourseLessonStats } from "@/lib/teacher-hub";
import { prisma } from "@/lib/prisma";
import { requireClassroomAccess } from "../access";
import RosterTable, { type RosterRow } from "./RosterTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tab Học sinh — roster của riêng lớp này, mỗi dòng bấm được. */
export default async function ClassroomStudentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ class?: string }>;
}) {
  const { courseId } = await params;
  const { class: classId } = await searchParams;
  const { activeClass } = await requireClassroomAccess(courseId, classId);
  const classOpts = activeClass ? { classId: activeClass.id } : {};

  const [progress, gb, stats, enrollments, lessons] = await Promise.all([
    getCourseProgress(courseId, classOpts),
    buildGradebook(courseId, classOpts),
    getCourseLessonStats(courseId, classOpts),
    prisma.enrollment.findMany({
      where: { courseId },
      select: {
        userId: true,
        lastLessonId: true,
        user: { select: { name: true, email: true, image: true } },
      },
    }),
    prisma.lesson.findMany({
      where: { module: { courseId } },
      select: { id: true, title: true },
    }),
  ]);

  const titleById = new Map(lessons.map((l) => [l.id, l.title]));
  const cellsByUser = new Map(gb.students.map((s) => [s.user.id, s.cells]));
  // Hạn nộp đã qua ⇒ không có bài nộp là "chưa nộp"; chưa tới hạn thì không tính.
  const overdueItems = stats.filter((s) => s.dueAt != null && s.dueAt.getTime() < Date.now());

  const rows: RosterRow[] = enrollments
    .map((e) => {
      const p = progress.byUser.get(e.userId);
      const completed = p?.completed ?? 0;
      const cells = cellsByUser.get(e.userId) ?? {};

      const pcts = gb.items
        .map((i) => {
          const c = cells[i.lessonId];
          return c?.score != null && i.max > 0 ? (c.score / i.max) * 100 : null;
        })
        .filter((v): v is number => v != null);

      const missing = overdueItems.filter((s) => {
        const c = cells[s.lessonId];
        return !c || (c.score == null && c.status == null);
      }).length;

      return {
        userId: e.userId,
        name: e.user.name?.trim() || e.user.email,
        email: e.user.email,
        image: e.user.image,
        currentLesson: e.lastLessonId ? (titleById.get(e.lastLessonId) ?? null) : null,
        completed,
        total: progress.totalLessons,
        percent:
          progress.totalLessons > 0 ? Math.round((completed / progress.totalLessons) * 100) : 0,
        avgPercent: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null,
        missing,
      };
    })
    // Tiến độ thấp trước — em cần chú ý nhất nằm ngay dòng đầu.
    .sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name));

  return <RosterTable courseId={courseId} rows={rows} />;
}
