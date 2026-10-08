import { lessonFilterFromQuery } from "@/lib/classroom-filters";
import { getCourseLessonStats } from "@/lib/teacher-hub";
import { requireClassroomAccess } from "../access";
import LessonStatsTable from "./LessonStatsTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tab Bài học — trục "bài nào bao nhiêu bài nộp, bao nhiêu chưa chấm". */
export default async function ClassroomLessonsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ class?: string; filter?: string }>;
}) {
  const { courseId } = await params;
  const { class: classId, filter } = await searchParams;
  const { activeClass } = await requireClassroomAccess(courseId, classId);

  const stats = await getCourseLessonStats(
    courseId,
    activeClass ? { classId: activeClass.id } : undefined,
  );

  return (
    <LessonStatsTable
      // `initialFilter` chỉ được đọc lúc mount: key theo nó (xem students/page.tsx).
      key={lessonFilterFromQuery(filter) ?? "all"}
      courseId={courseId}
      initialFilter={lessonFilterFromQuery(filter)}
      rows={stats.map((s) => ({
        lessonId: s.lessonId,
        title: s.title,
        type: s.type,
        moduleTitle: s.moduleTitle,
        questionCount: s.questionCount,
        submitted: s.submitted,
        totalStudents: s.totalStudents,
        ungraded: s.ungraded,
        missing: s.missing,
        avgPercent: s.avgPercent,
        dueAt: s.dueAt ? s.dueAt.toISOString() : null,
        highRisk: s.highRisk,
      }))}
    />
  );
}
