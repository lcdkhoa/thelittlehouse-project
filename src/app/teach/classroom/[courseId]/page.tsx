import { Box } from "@mui/material";
import { getCourseProgress } from "@/lib/course-progress";
import { buildGradebook } from "@/lib/gradebook";
import { getGradingQueue, getGradingQueueCounts } from "@/lib/teacher-hub";
import { getT } from "@/i18n/server";
import { prisma } from "@/lib/prisma";
import StatStrip, { Stat } from "@/components/StatStrip";
import { ChartBarIcon, ClipboardCheckIcon, GradeIcon, SproutIcon } from "@/components/icons";
import GradingQueue from "../components/GradingQueue";
import HubLinkButton from "../components/HubLinkButton";
import { requireClassroomAccess } from "./access";
import FallingBehindPanel, { type BehindRow } from "./components/FallingBehindPanel";
import ModuleProgressPanel from "./components/ModuleProgressPanel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Dưới ngưỡng này thì coi là đang tụt lại so với lớp. */
const BEHIND_PERCENT = 40;
const BEHIND_LIST = 3;
const CLASS_QUEUE_PREVIEW = 3;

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
  const t = await getT();

  const classOpts = activeClass ? { classId: activeClass.id } : {};

  const [progress, gb, queue, counts, lessons] = await Promise.all([
    getCourseProgress(courseId, classOpts),
    buildGradebook(courseId, classOpts),
    getGradingQueue(user, { courseId, take: CLASS_QUEUE_PREVIEW }),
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
    .filter((u) => u.percent < BEHIND_PERCENT)
    .sort((a, b) => a.percent - b.percent);

  const behindUsers = behind.length
    ? await prisma.user.findMany({
        where: { id: { in: behind.slice(0, BEHIND_LIST).map((b) => b.userId) } },
        select: { id: true, name: true, email: true, image: true },
      })
    : [];
  const userById = new Map(behindUsers.map((u) => [u.id, u]));

  const behindRows: BehindRow[] = behind.slice(0, BEHIND_LIST).map((b) => {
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

  return (
    <>
      <StatStrip>
        <Stat
          icon={<ChartBarIcon size={20} />}
          value={`${avgProgress}%`}
          label={t("teach.hub.overview.avgProgress")}
          palette="primary"
        />
        <Stat
          icon={<ClipboardCheckIcon size={20} />}
          value={counts.total}
          label={t("teach.hub.stats.toGrade")}
          palette="error"
        />
        <Stat
          icon={<GradeIcon size={20} />}
          value={avgScore != null ? `${avgScore}%` : "—"}
          label={t("teach.hub.overview.avgScore")}
          palette="info"
        />
        <Stat
          icon={<SproutIcon size={20} />}
          value={behind.length}
          label={t("teach.hub.overview.fallingBehind")}
          palette="warning"
        />
      </StatStrip>

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1.65fr 1fr" },
          gap: 2,
          alignItems: "start",
        }}
      >
        <ModuleProgressPanel
          modules={progress.byModule.map((m) => ({
            moduleId: m.moduleId,
            title: m.title,
            totalLessons: m.totalLessons,
            completedUsers: m.completedUsers,
          }))}
          totalStudents={progress.totalStudents}
        />

        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <GradingQueue
            title={t("teach.hub.overview.classWork")}
            total={counts.total}
            items={queue.map((q) => ({
              submissionId: q.submissionId,
              status: q.status,
              submittedAt: q.submittedAt.toISOString(),
              student: { id: q.student.id, name: q.student.name, image: q.student.image },
              lessonId: q.lessonId,
              lessonTitle: q.lessonTitle,
              courseId: q.courseId,
              courseTitle: q.courseTitle,
              questionCount: q.questionCount,
              attachmentCount: q.attachmentCount,
            }))}
            footer={
              counts.total > 0 ? (
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "flex-end",
                    px: { xs: 2, sm: 2.5 },
                    py: 1.25,
                    borderTop: "1px solid",
                    borderColor: "divider",
                  }}
                >
                  <HubLinkButton
                    href={`/teach/classroom/${courseId}/lessons`}
                    buttonVariant="ghost"
                    size="small"
                  >
                    {t("teach.hub.overview.toLessonsTab")}
                  </HubLinkButton>
                </Box>
              ) : null
            }
          />

          <FallingBehindPanel courseId={courseId} rows={behindRows} />
        </Box>
      </Box>
    </>
  );
}
