import { getCourseLessonStats } from "@/lib/teacher-hub";
import { requireClassroomAccess } from "../access";
import LessonStatsTable from "./LessonStatsTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tab Bài học — trục "bài nào bao nhiêu bài nộp, bao nhiêu chưa chấm". */
export default async function ClassroomLessonsPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  await requireClassroomAccess(courseId);

  const stats = await getCourseLessonStats(courseId);

  return (
    <LessonStatsTable
      courseId={courseId}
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
