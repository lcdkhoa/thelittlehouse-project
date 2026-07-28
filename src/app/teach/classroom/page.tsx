import type { Metadata } from "next";
import { Stack } from "@mui/material";
import { getCurrentUser } from "@/lib/auth";
import { getCoursesProgressSummary } from "@/lib/course-progress";
import {
  getAttentionItems,
  getGradingQueue,
  getGradingQueueCounts,
  getPendingCountByCourse,
  searchStudents,
  teacherCourseScope,
} from "@/lib/teacher-hub";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import StatStrip, { Stat } from "@/components/StatStrip";
import { AlertIcon, ClipboardCheckIcon, ClockIcon, RestoreIcon } from "@/components/icons";
import AttentionPanel from "./components/AttentionPanel";
import CourseFilter from "./components/CourseFilter";
import CourseGrid from "./components/CourseGrid";
import GradingQueue from "./components/GradingQueue";
import StudentResults from "./components/StudentResults";
import StudentSearch from "./components/StudentSearch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Số dòng hiện sẵn trong hàng đợi; phần còn lại chỉ báo bằng con số tổng. */
const QUEUE_PREVIEW = 5;

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("teach.hub.title");
}

/**
 * Tầng 1 của khu quản lý tập trung: điều phối mọi lớp.
 *
 * Chỉ dùng các phép đếm rẻ — KHÔNG dựng ma trận sổ điểm ở đây (xem ghi chú trong
 * `src/lib/course-progress.ts`). Ma trận là dữ liệu theo từng khóa, nó thuộc tầng 2.
 */
export default async function ClassroomHubPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; q?: string }>;
}) {
  const user = await getCurrentUser();
  const t = await getT();
  // Layout /teach đã chặn người ngoài; nhánh này chỉ để thu hẹp kiểu.
  if (!user) return null;

  const sp = await searchParams;
  const courseId = sp.course && sp.course !== "all" ? sp.course : undefined;
  const query = (sp.q ?? "").trim();

  const courses = await prisma.course.findMany({
    where: teacherCourseScope(user),
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, ownerId: true },
  });
  const courseIds = courses.map((c) => c.id);

  const [queue, counts, allAttention, progress, pendingByCourse, students] = await Promise.all([
    getGradingQueue(user, { courseId, take: QUEUE_PREVIEW }),
    getGradingQueueCounts(user, courseId),
    // Lấy KHÔNG lọc rồi lọc ở JS: lưới lớp vẫn cần cảnh báo của mọi lớp để gắn
    // chip, còn panel bên trên chỉ hiện phần thuộc lớp đang lọc. Một lần quét.
    getAttentionItems(user),
    getCoursesProgressSummary(courseIds),
    getPendingCountByCourse(user),
    // Không gõ gì thì hàm trả mảng rỗng ngay, không chạm DB.
    searchStudents(user, { q: query, courseId }),
  ]);

  const attention = courseId ? allAttention.filter((a) => a.courseId === courseId) : allAttention;
  const sum = (kind: "INTEGRITY" | "OVERDUE") =>
    attention.filter((a) => a.kind === kind).reduce((s, a) => s + a.count, 0);

  const alertsByCourse = new Map<string, number>();
  for (const a of allAttention) {
    if (a.kind !== "INTEGRITY") continue;
    alertsByCourse.set(a.courseId, (alertsByCourse.get(a.courseId) ?? 0) + a.count);
  }

  const totalStudents = [...progress.values()].reduce((s, p) => s + p.students, 0);

  return (
    <PageContainer tier="wide">
      <PageHeader
        eyebrow={t("teach.hub.eyebrow")}
        title={t("teach.hub.title")}
        subtitle={t("teach.hub.subtitle", { courses: courses.length, students: totalStudents })}
        action={
          <Stack direction={{ xs: "column", sm: "row" }} sx={{ gap: 1.25 }}>
            <StudentSearch initialQuery={query} courseId={courseId} />
            <CourseFilter courses={courses} current={courseId ?? "all"} />
          </Stack>
        }
      />

      <StatStrip>
        <Stat
          icon={<ClipboardCheckIcon size={20} />}
          value={counts.submitted}
          label={t("teach.hub.stats.toGrade")}
          palette="error"
        />
        <Stat
          icon={<RestoreIcon size={20} />}
          value={counts.returned}
          label={t("teach.hub.stats.returned")}
          palette="warning"
        />
        <Stat
          icon={<AlertIcon size={20} />}
          value={sum("INTEGRITY")}
          label={t("teach.hub.stats.integrity")}
          palette="warning"
        />
        <Stat
          icon={<ClockIcon size={20} />}
          value={sum("OVERDUE")}
          label={t("teach.hub.stats.overdue")}
          palette="info"
        />
      </StatStrip>

      <Stack spacing={2.5}>
        {/* Đang tra cứu thì kết quả lên đầu — đó là thứ giáo viên vừa hỏi.
            Phần điều phối bên dưới giữ nguyên, không bị thay thế. */}
        {query ? <StudentResults rows={students} query={query} /> : null}

        <GradingQueue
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
        />

        <AttentionPanel
          items={attention.map((a) => ({
            kind: a.kind,
            courseId: a.courseId,
            courseTitle: a.courseTitle,
            lessonId: a.lessonId,
            lessonTitle: a.lessonTitle,
            count: a.count,
            totalStudents: a.totalStudents,
            dueAt: a.dueAt ? a.dueAt.toISOString() : null,
            awayCount: a.awayCount,
            copyCount: a.copyCount,
          }))}
        />

        <CourseGrid
          courses={courses.map((c) => ({
            id: c.id,
            title: c.title,
            isOwner: c.ownerId === user.id,
            students: progress.get(c.id)?.students ?? 0,
            avgPercent: progress.get(c.id)?.avgPercent ?? 0,
            pending: pendingByCourse.get(c.id) ?? 0,
            alerts: alertsByCourse.get(c.id) ?? 0,
          }))}
        />
      </Stack>
    </PageContainer>
  );
}
