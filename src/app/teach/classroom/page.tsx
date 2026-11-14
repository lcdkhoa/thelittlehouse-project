import type { Metadata } from "next";
import { Stack } from "@mui/material";
import { getCurrentUser } from "@/lib/auth";
import {
  INBOX_PAGE_SIZE,
  clampPage,
  parseInboxFilter,
  parsePageSize,
  parsePositiveInt,
  pickDefaultInbox,
  sliceForPage,
  type InboxFilter,
} from "@/lib/classroom-pagination";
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
import CourseTable from "./components/CourseTable";
import HubScopeNotice from "./components/HubScopeNotice";
import type { QueueRow } from "./components/QueueItemRow";
import StudentResults from "./components/StudentResults";
import StudentSearch from "./components/StudentSearch";
import WorkInbox from "./components/WorkInbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE_PATH = "/teach/classroom";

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
  searchParams: Promise<{
    course?: string;
    q?: string;
    coursePage?: string;
    coursePageSize?: string;
    inbox?: string;
    inboxPage?: string;
  }>;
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
    select: {
      id: true,
      title: true,
      ownerId: true,
      // Chỉ hàng co-teacher CỦA người xem: rỗng ⇒ không phải co-teacher (admin bypass).
      teachers: { where: { userId: user.id, status: "ACCEPTED" }, select: { userId: true } },
    },
  });
  const courseIds = courses.map((c) => c.id);

  const [counts, allAttention, progress, pendingByCourse, students] = await Promise.all([
    getGradingQueueCounts(user, courseId),
    // Lấy KHÔNG lọc rồi lọc ở JS: bảng khóa vẫn cần cảnh báo của mọi khóa để gắn
    // chip, còn hộp thư chỉ hiện phần thuộc khóa đang lọc. Một lần quét.
    getAttentionItems(user),
    getCoursesProgressSummary(courseIds),
    // Cùng định nghĩa "chờ chấm" với hộp thư bên dưới (chỉ SUBMITTED): bài "trả lại"
    // đang đợi học sinh, giáo viên chưa có việc gì để làm.
    getPendingCountByCourse(user, { status: "SUBMITTED" }),
    // Không gõ gì thì hàm trả mảng rỗng ngay, không chạm DB.
    searchStudents(user, { q: query, courseId }),
  ]);

  const attention = courseId ? allAttention.filter((a) => a.courseId === courseId) : allAttention;
  const integrityRows = attention.filter((a) => a.kind === "INTEGRITY");
  const overdueRows = attention.filter((a) => a.kind === "OVERDUE");
  const sumCount = (rows: typeof attention) => rows.reduce((n, r) => n + r.count, 0);

  const inboxCounts: Record<InboxFilter, number> = {
    toGrade: counts.submitted,
    returned: counts.returned,
    overdue: sumCount(overdueRows),
    integrity: sumCount(integrityRows),
  };
  const requestedInbox = parseInboxFilter(sp.inbox);
  const inbox = requestedInbox ?? pickDefaultInbox(inboxCounts);
  const isQueue = inbox === "toGrade" || inbox === "returned";
  // Quá hạn / liêm chính phân trang theo SỐ DÒNG (mỗi bài một dòng), không theo `count`.
  const inboxTotalRows = isQueue
    ? inboxCounts[inbox]
    : (inbox === "overdue" ? overdueRows : integrityRows).length;
  const inboxPage = clampPage(parsePositiveInt(sp.inboxPage), inboxTotalRows, INBOX_PAGE_SIZE);

  const queue = isQueue
    ? await getGradingQueue(user, {
        courseId,
        take: INBOX_PAGE_SIZE,
        skip: (inboxPage - 1) * INBOX_PAGE_SIZE,
        status: inbox === "toGrade" ? "SUBMITTED" : "RETURNED",
      })
    : [];
  const attentionPage = isQueue
    ? []
    : sliceForPage(inbox === "overdue" ? overdueRows : integrityRows, inboxPage, INBOX_PAGE_SIZE);

  const alertsByCourse = new Map<string, number>();
  for (const a of allAttention) {
    if (a.kind !== "INTEGRITY") continue;
    alertsByCourse.set(a.courseId, (alertsByCourse.get(a.courseId) ?? 0) + a.count);
  }

  const coursePageSize = parsePageSize(sp.coursePageSize);
  const coursePage = clampPage(parsePositiveInt(sp.coursePage), courses.length, coursePageSize);
  const pagedCourses = sliceForPage(courses, coursePage, coursePageSize);

  // Hai bảng chia sẻ một URL: mỗi pager phải giữ nguyên tham số của bảng kia.
  const scopeParams: Record<string, string> = {
    ...(courseId ? { course: courseId } : {}),
    ...(query ? { q: query } : {}),
  };
  const inboxParams: Record<string, string> =
    requestedInbox || inboxPage > 1
      ? { inbox, ...(inboxPage > 1 ? { inboxPage: String(inboxPage) } : {}) }
      : {};
  const courseParams: Record<string, string> = {
    ...(coursePage > 1 ? { coursePage: String(coursePage) } : {}),
    ...(coursePageSize !== parsePageSize(undefined)
      ? { coursePageSize: String(coursePageSize) }
      : {}),
  };

  const totalStudents = [...progress.values()].reduce((s, p) => s + p.students, 0);
  const scopedTitle = courseId ? courses.find((c) => c.id === courseId)?.title : undefined;

  const toQueueRow = (q: (typeof queue)[number]): QueueRow => ({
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
  });

  return (
    <PageContainer tier="wide">
      <PageHeader
        eyebrow={t("teach.hub.eyebrow")}
        title={t("teach.hub.title")}
        subtitle={t("teach.hub.subtitle", { courses: courses.length, students: totalStudents })}
        action={<StudentSearch initialQuery={query} courseId={courseId} />}
      />

      {scopedTitle ? <HubScopeNotice courseTitle={scopedTitle} /> : null}

      <Stack spacing={2.5}>
        {/* Đang tra cứu thì kết quả lên đầu — đó là thứ giáo viên vừa hỏi. */}
        {query ? <StudentResults rows={students} query={query} /> : null}

        <CourseTable
          courses={pagedCourses.map((c) => ({
            id: c.id,
            title: c.title,
            relation:
              c.ownerId === user.id ? "owner" : c.teachers.length > 0 ? "coTeacher" : "admin",
            students: progress.get(c.id)?.students ?? 0,
            avgPercent: progress.get(c.id)?.avgPercent ?? 0,
            pending: pendingByCourse.get(c.id) ?? 0,
            alerts: alertsByCourse.get(c.id) ?? 0,
          }))}
          pager={{
            page: coursePage,
            pageSize: coursePageSize,
            total: courses.length,
            basePath: BASE_PATH,
            params: { ...scopeParams, ...inboxParams },
          }}
        />

        <WorkInbox
          filter={inbox}
          counts={inboxCounts}
          rowTotal={inboxTotalRows}
          queueRows={queue.map(toQueueRow)}
          attentionRows={attentionPage.map((a) => ({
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
            attemptIds: a.attemptIds,
          }))}
          page={inboxPage}
          pageSize={INBOX_PAGE_SIZE}
          basePath={BASE_PATH}
          baseParams={{ ...scopeParams, ...courseParams }}
        />
      </Stack>
    </PageContainer>
  );
}
