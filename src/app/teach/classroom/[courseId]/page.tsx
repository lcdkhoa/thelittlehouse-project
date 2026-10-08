import { Box } from "@mui/material";
import { getCourseProgress } from "@/lib/course-progress";
import { isBehind } from "@/lib/classroom-filters";
import { buildGradebook } from "@/lib/gradebook";
import { getCourseLessonStats, getGradingQueue, getGradingQueueCounts } from "@/lib/teacher-hub";
import { prisma } from "@/lib/prisma";
import { requireClassroomAccess } from "./access";
import ClassStatsStrip from "./components/ClassStatsStrip";
import ClassWorkPanel, { type BehindRow, type UpcomingRow } from "./components/ClassWorkPanel";
import ModuleRoutePanel from "./components/ModuleRoutePanel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Số dòng mỗi danh sách trong panel "Việc của lớp này". */
const WORK_PREVIEW = 5;
/** Số hạn nộp hiện ở trạng thái "lớp đang ổn". */
const UPCOMING_LIST = 2;

/**
 * Tab Tổng quan của một lớp — trả lời "lớp này đang tắc ở đâu", thứ mà tầng 1
 * không nói được vì nó gộp mọi lớp.
 */
export default async function ClassroomOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ class?: string }>;
}) {
  const { courseId } = await params;
  const { class: classId } = await searchParams;
  const { user, activeClass } = await requireClassroomAccess(courseId, classId);

  const classOpts = activeClass ? { classId: activeClass.id } : {};

  const [progress, gb, queue, counts, lessons] = await Promise.all([
    getCourseProgress(courseId, classOpts),
    buildGradebook(courseId, classOpts),
    // Chữ trên chip là "Chờ chấm" ⇒ chỉ SUBMITTED; bài "trả lại" đang đợi học sinh.
    getGradingQueue(user, { courseId, take: WORK_PREVIEW, status: "SUBMITTED" }),
    getGradingQueueCounts(user, courseId),
    prisma.lesson.findMany({
      where: { module: { courseId } },
      select: { id: true, module: { select: { title: true } } },
    }),
  ]);

  // Tiến độ trung bình lớp: trung bình cộng tỉ lệ hoàn thành của từng học sinh.
  const perUserPercent = [...progress.byUser.entries()].map(([userId, p]) => ({
    userId,
    percent:
      progress.totalLessons > 0 ? Math.round((p.completed / progress.totalLessons) * 100) : 0,
    completed: p.completed,
    lastLessonId: p.lastLessonId,
  }));
  const avgProgress = perUserPercent.length
    ? Math.round(perUserPercent.reduce((s, u) => s + u.percent, 0) / perUserPercent.length)
    : 0;

  // Điểm trung bình lớp. Điểm quiz là phần trăm còn điểm bài tập là điểm số trên
  // thang riêng của nó, nên phải quy về % TRƯỚC rồi mới lấy trung bình — cộng
  // thẳng hai thang khác nhau sẽ ra một con số vô nghĩa (giống GradebookView).
  const studentAverages = gb.students
    .map((s) => {
      const pcts = gb.items
        .map((i) => {
          const c = s.cells[i.lessonId];
          return c?.score != null && i.max > 0 ? (c.score / i.max) * 100 : null;
        })
        .filter((v): v is number => v != null);
      return pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null;
    })
    .filter((v): v is number => v != null);
  const avgScore = studentAverages.length
    ? Math.round(studentAverages.reduce((a, b) => a + b, 0) / studentAverages.length)
    : null;

  const moduleTitleByLesson = new Map(lessons.map((l) => [l.id, l.module.title]));
  const firstModuleTitle = progress.byModule[0]?.title ?? "";

  const behind = perUserPercent
    .filter((u) => isBehind(u.percent))
    .sort((a, b) => a.percent - b.percent);

  const behindUsers = behind.length
    ? await prisma.user.findMany({
        where: { id: { in: behind.slice(0, WORK_PREVIEW).map((b) => b.userId) } },
        select: { id: true, name: true, email: true, image: true },
      })
    : [];
  const userById = new Map(behindUsers.map((u) => [u.id, u]));

  const behindRows: BehindRow[] = behind.slice(0, WORK_PREVIEW).map((b) => {
    const u = userById.get(b.userId);
    return {
      userId: b.userId,
      name: u?.name?.trim() || u?.email || b.userId,
      image: u?.image ?? null,
      completed: b.completed,
      total: progress.totalLessons,
      percent: b.percent,
      moduleTitle: b.lastLessonId
        ? (moduleTitleByLesson.get(b.lastLessonId) ?? firstModuleTitle)
        : firstModuleTitle,
    };
  });

  const withClass = (path: string, filter?: string) => {
    const p = new URLSearchParams();
    if (filter) p.set("filter", filter);
    if (activeClass) p.set("class", activeClass.id);
    const qs = p.toString();
    return `/teach/classroom/${courseId}/${path}${qs ? `?${qs}` : ""}`;
  };

  // Chỉ khi lớp thật sự ổn mới cần "sắp tới" — đừng trả giá một truy vấn nữa lúc đang bận.
  const calm = counts.submitted === 0 && behind.length === 0;
  const now = Date.now();
  const upcoming: UpcomingRow[] = calm
    ? (await getCourseLessonStats(courseId, classOpts))
        .filter((s) => s.dueAt != null && s.dueAt.getTime() > now)
        .sort((a, b) => a.dueAt!.getTime() - b.dueAt!.getTime())
        .slice(0, UPCOMING_LIST)
        .map((s) => ({
          lessonId: s.lessonId,
          title: s.title,
          dueAt: s.dueAt!.toISOString(),
          submitted: s.submitted,
          totalStudents: s.totalStudents,
        }))
    : [];

  return (
    <>
      <ClassStatsStrip
        avgProgress={avgProgress}
        avgScore={avgScore}
        students={progress.totalStudents}
      />

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1.55fr 1fr" },
          gap: 2,
          // Hai panel cao bằng nhau; mỗi panel tự ghim chân xuống đáy.
          alignItems: "stretch",
        }}
      >
        <ClassWorkPanel
          courseId={courseId}
          grade={{
            total: counts.submitted,
            rows: queue.map((q) => ({
              submissionId: q.submissionId,
              studentName: q.student.name,
              studentImage: q.student.image,
              lessonId: q.lessonId,
              lessonTitle: q.lessonTitle,
              submittedAt: q.submittedAt.toISOString(),
            })),
          }}
          behind={{ total: behind.length, rows: behindRows }}
          upcoming={upcoming}
          gradeHref={withClass("lessons", "need-grading")}
          behindHref={withClass("students", "behind")}
          gradebookHref={withClass("gradebook")}
        />

        <ModuleRoutePanel
          modules={progress.byModule.map((m) => ({
            moduleId: m.moduleId,
            title: m.title,
            totalLessons: m.totalLessons,
            completedUsers: m.completedUsers,
          }))}
          totalStudents={progress.totalStudents}
        />
      </Box>
    </>
  );
}
