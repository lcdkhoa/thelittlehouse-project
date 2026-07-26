import "server-only";
import { Prisma } from "@prisma/client";
import { parseQuestions } from "./assignment-questions";
import { buildGradebook } from "./gradebook";
import { prisma } from "./prisma";
import type { ProctorReport } from "./quiz-proctor";

/**
 * Dữ liệu cho khu quản lý tập trung của giáo viên (`/teach/classroom`).
 *
 * Nguyên tắc chi phí: tầng 1 gộp mọi lớp nên chỉ được dùng các phép đếm rẻ.
 * Tuyệt đối KHÔNG gọi `buildGradebook` theo vòng lặp qua các khóa ở tầng này —
 * hàm đó là O(học sinh × hạng mục) và sẽ làm chậm đúng trang giáo viên mở đầu tiên.
 */

/** Chỉ cần hai trường này để quyết định phạm vi — nhận thẳng kết quả `getCurrentUser`. */
export interface HubUser {
  id: string;
  role: string;
}

/**
 * Các khóa giáo viên này được quản lý: sở hữu HOẶC là co-teacher đã ACCEPTED.
 * Admin bypass (thấy tất cả) — nhất quán với `teach/page.tsx`.
 */
export function teacherCourseScope(user: HubUser): Prisma.CourseWhereInput {
  if (user.role === "admin") return {};
  return {
    OR: [{ ownerId: user.id }, { teachers: { some: { userId: user.id, status: "ACCEPTED" } } }],
  };
}

/** Ghép phạm vi giáo viên với bộ lọc một khóa cụ thể (nếu có). */
function courseFilter(user: HubUser, courseId?: string): Prisma.CourseWhereInput {
  return { ...teacherCourseScope(user), ...(courseId ? { id: courseId } : {}) };
}

const PENDING_STATUSES: Prisma.EnumSubmissionStatusFilter = {
  in: ["SUBMITTED", "RETURNED"],
};

export interface QueueItem {
  submissionId: string;
  status: "SUBMITTED" | "RETURNED";
  submittedAt: Date;
  student: { id: string; name: string; email: string; image: string | null };
  lessonId: string;
  lessonTitle: string;
  courseId: string;
  courseTitle: string;
  /** Số câu hỏi viết (D-256); 0 = bài một ô tự do kiểu cũ. */
  questionCount: number;
  attachmentCount: number;
}

/**
 * Hàng đợi chấm bài: (a) SUBMITTED + (b) RETURNED.
 * Mặc định cũ nhất trước — bài chờ lâu nhất phải lên đầu, không phải bài mới nhất.
 */
export async function getGradingQueue(
  user: HubUser,
  opts: { courseId?: string; take?: number; skip?: number } = {},
): Promise<QueueItem[]> {
  const rows = await prisma.submission.findMany({
    where: {
      status: PENDING_STATUSES,
      assignment: { lesson: { module: { course: courseFilter(user, opts.courseId) } } },
    },
    orderBy: { submittedAt: "asc" },
    skip: opts.skip ?? 0,
    take: opts.take ?? 5,
    select: {
      id: true,
      status: true,
      submittedAt: true,
      attachments: true,
      user: { select: { id: true, name: true, email: true, image: true } },
      assignment: {
        select: {
          questions: true,
          lesson: {
            select: {
              id: true,
              title: true,
              module: { select: { course: { select: { id: true, title: true } } } },
            },
          },
        },
      },
    },
  });

  return rows.map((r) => ({
    submissionId: r.id,
    status: r.status as "SUBMITTED" | "RETURNED",
    submittedAt: r.submittedAt,
    student: {
      id: r.user.id,
      // Học sinh có thể chưa đặt tên — rơi về email chứ không hiện ô trống.
      name: r.user.name?.trim() || r.user.email,
      email: r.user.email,
      image: r.user.image,
    },
    lessonId: r.assignment.lesson.id,
    lessonTitle: r.assignment.lesson.title,
    courseId: r.assignment.lesson.module.course.id,
    courseTitle: r.assignment.lesson.module.course.title,
    // parseQuestions trả về null cho bài một ô tự do, KHÔNG phải mảng rỗng.
    questionCount: parseQuestions(r.assignment.questions)?.length ?? 0,
    attachmentCount: Array.isArray(r.attachments) ? r.attachments.length : 0,
  }));
}

export async function getGradingQueueCounts(
  user: HubUser,
  courseId?: string,
): Promise<{ submitted: number; returned: number; total: number }> {
  const groups = await prisma.submission.groupBy({
    by: ["status"],
    where: {
      status: PENDING_STATUSES,
      assignment: { lesson: { module: { course: courseFilter(user, courseId) } } },
    },
    _count: { _all: true },
  });
  const submitted = groups.find((g) => g.status === "SUBMITTED")?._count._all ?? 0;
  const returned = groups.find((g) => g.status === "RETURNED")?._count._all ?? 0;
  return { submitted, returned, total: submitted + returned };
}

/**
 * Số việc tồn đọng của TỪNG lớp, để gắn chip lên card ở tầng 1.
 * `Submission` không có cột courseId nên phải gộp theo assignment rồi quy về khóa —
 * hai truy vấn, thay vì kéo cả hàng đợi về đếm ở JS.
 */
export async function getPendingCountByCourse(user: HubUser): Promise<Map<string, number>> {
  const groups = await prisma.submission.groupBy({
    by: ["assignmentId"],
    where: {
      status: PENDING_STATUSES,
      assignment: { lesson: { module: { course: teacherCourseScope(user) } } },
    },
    _count: { _all: true },
  });
  const out = new Map<string, number>();
  if (!groups.length) return out;

  const assignments = await prisma.assignment.findMany({
    where: { id: { in: groups.map((g) => g.assignmentId) } },
    select: { id: true, lesson: { select: { module: { select: { courseId: true } } } } },
  });
  const courseByAssignment = new Map(
    assignments.map((a) => [a.id, a.lesson.module.courseId] as const),
  );

  for (const g of groups) {
    const courseId = courseByAssignment.get(g.assignmentId);
    if (!courseId) continue;
    out.set(courseId, (out.get(courseId) ?? 0) + g._count._all);
  }
  return out;
}

export interface AttentionItem {
  kind: "INTEGRITY" | "OVERDUE";
  courseId: string;
  courseTitle: string;
  lessonId: string;
  lessonTitle: string;
  /** INTEGRITY: số học sinh rủi ro cao. OVERDUE: số em chưa nộp. */
  count: number;
  /** OVERDUE: tổng số học sinh của lớp, để hiện "5/18". */
  totalStudents?: number;
  dueAt?: Date | null;
  /** INTEGRITY: gộp từ các báo cáo, để viết dòng phụ. */
  awayCount?: number;
  copyCount?: number;
}

/**
 * Trần quét. `QuizAttempt.integrity` là Json nên mức rủi ro phải lọc ở JS; giới hạn
 * này giữ cho một giáo viên rất nhiều lớp không kéo về vô hạn bản ghi. Quét theo
 * thứ tự mới nhất trước, nên khi chạm trần thì thứ bị bỏ là các lượt thi cũ nhất.
 */
const ATTENTION_SCAN_CAP = 500;

/**
 * (d) cảnh báo liêm chính + (e) quá hạn chưa nộp.
 *
 * (e) ở đây CHỈ là con số gộp: `count(enrollment) − count(submission)`. Danh sách tên
 * ai chưa nộp chỉ tính ở tầng 2, khi đã khoanh vào đúng một khóa.
 */
export async function getAttentionItems(
  user: HubUser,
  opts: { courseId?: string } = {},
): Promise<AttentionItem[]> {
  const course = courseFilter(user, opts.courseId);

  // ── (d) Liêm chính ────────────────────────────────────────────────────────
  const attempts = await prisma.quizAttempt.findMany({
    where: {
      score: { not: null },
      integrity: { not: Prisma.DbNull },
      lesson: { module: { course } },
    },
    orderBy: { createdAt: "desc" },
    take: ATTENTION_SCAN_CAP,
    select: {
      userId: true,
      integrity: true,
      lesson: {
        select: {
          id: true,
          title: true,
          module: { select: { course: { select: { id: true, title: true } } } },
        },
      },
    },
  });

  type IntegrityAcc = AttentionItem & { users: Set<string> };
  const integrityByLesson = new Map<string, IntegrityAcc>();
  for (const a of attempts) {
    const report = a.integrity as unknown as ProctorReport | null;
    if (report?.risk !== "high") continue;
    const key = a.lesson.id;
    const acc: IntegrityAcc = integrityByLesson.get(key) ?? {
      kind: "INTEGRITY",
      courseId: a.lesson.module.course.id,
      courseTitle: a.lesson.module.course.title,
      lessonId: a.lesson.id,
      lessonTitle: a.lesson.title,
      count: 0,
      awayCount: 0,
      copyCount: 0,
      users: new Set<string>(),
    };
    // Một học sinh thi lại nhiều lần vẫn chỉ là MỘT người cần xem lại.
    if (!acc.users.has(a.userId)) {
      acc.users.add(a.userId);
      acc.count += 1;
      acc.awayCount = (acc.awayCount ?? 0) + (report.awayCount ?? 0);
      acc.copyCount = (acc.copyCount ?? 0) + (report.copyCount ?? 0);
    }
    integrityByLesson.set(key, acc);
  }

  // ── (e) Quá hạn chưa nộp ──────────────────────────────────────────────────
  const now = new Date();
  const overdueAssignments = await prisma.assignment.findMany({
    where: { dueAt: { lt: now }, lesson: { module: { course } } },
    take: ATTENTION_SCAN_CAP,
    select: {
      id: true,
      dueAt: true,
      _count: { select: { submissions: true } },
      lesson: {
        select: {
          id: true,
          title: true,
          module: { select: { course: { select: { id: true, title: true } } } },
        },
      },
    },
  });

  const overdueCourseIds = [...new Set(overdueAssignments.map((a) => a.lesson.module.course.id))];
  const enrollGroups = overdueCourseIds.length
    ? await prisma.enrollment.groupBy({
        by: ["courseId"],
        where: { courseId: { in: overdueCourseIds } },
        _count: { _all: true },
      })
    : [];
  const studentsByCourse = new Map(enrollGroups.map((g) => [g.courseId, g._count._all]));

  const overdue: AttentionItem[] = [];
  for (const a of overdueAssignments) {
    const courseId = a.lesson.module.course.id;
    const enrolled = studentsByCourse.get(courseId) ?? 0;
    // Clamp: một học sinh rời lớp SAU khi đã nộp làm hiệu số này âm.
    const missing = Math.max(0, enrolled - a._count.submissions);
    if (missing === 0) continue;
    overdue.push({
      kind: "OVERDUE",
      courseId,
      courseTitle: a.lesson.module.course.title,
      lessonId: a.lesson.id,
      lessonTitle: a.lesson.title,
      count: missing,
      totalStudents: enrolled,
      dueAt: a.dueAt,
    });
  }

  // Rủi ro trước (cần mắt người), rồi tới bài quá hạn lâu nhất.
  const integrity: AttentionItem[] = [...integrityByLesson.values()].map(
    ({ users: _users, ...rest }) => rest,
  );
  overdue.sort((x, y) => (x.dueAt?.getTime() ?? 0) - (y.dueAt?.getTime() ?? 0));
  return [...integrity, ...overdue];
}

export interface LessonStat {
  lessonId: string;
  assignmentId: string | null;
  title: string;
  type: "QUIZ" | "ASSIGNMENT";
  /** 100 với quiz (thang phần trăm), maxPoints với bài tập. */
  max: number;
  moduleTitle: string;
  questionCount: number;
  /** Số học sinh đã nộp / đã có điểm. */
  submitted: number;
  totalStudents: number;
  /** Chỉ ASSIGNMENT: số bài SUBMITTED/RETURNED. QUIZ luôn 0 — máy chấm. */
  ungraded: number;
  /**
   * null = bài không đặt hạn, hoặc hạn chưa tới. Cột hiển thị phải để TRỐNG khi
   * null chứ không hiện 0 — số 0 hàm ý "ai cũng nộp rồi", một lời nói dối.
   */
  missing: number | null;
  avgPercent: number | null;
  dueAt: Date | null;
  /** Số học sinh có lượt thi bị chấm rủi ro cao (D-182). */
  highRisk: number;
}

/**
 * Thống kê từng hạng mục chấm điểm của MỘT khóa.
 *
 * Ở đây dùng `buildGradebook` một lần cho cả khóa (không phân trang): chấp nhận
 * được vì đã khoanh vào một lớp, và giữ được đúng một nguồn sự thật cho điểm —
 * "đã nộp" hay "điểm trung bình" ở tab này không bao giờ lệch với sổ điểm. Cấm
 * gọi hàm này theo vòng lặp qua nhiều khóa ở tầng 1.
 */
export async function getCourseLessonStats(courseId: string): Promise<LessonStat[]> {
  const [gb, meta] = await Promise.all([
    buildGradebook(courseId),
    prisma.lesson.findMany({
      where: { module: { courseId }, type: { in: ["QUIZ", "ASSIGNMENT"] } },
      select: {
        id: true,
        module: { select: { title: true } },
        assignment: { select: { dueAt: true, questions: true } },
      },
    }),
  ]);
  const metaById = new Map(meta.map((m) => [m.id, m]));
  const now = Date.now();

  return gb.items.map((item) => {
    const m = metaById.get(item.lessonId);
    const cells = gb.students.map((s) => s.cells[item.lessonId]);

    const submitted = cells.filter((c) => c && (c.score != null || c.status != null)).length;
    const ungraded =
      item.type === "ASSIGNMENT"
        ? cells.filter((c) => c?.status === "SUBMITTED" || c?.status === "RETURNED").length
        : 0;
    const scored = cells
      .map((c) => (c?.score != null && item.max > 0 ? (c.score / item.max) * 100 : null))
      .filter((v): v is number => v != null);
    const dueAt = m?.assignment?.dueAt ?? null;

    return {
      lessonId: item.lessonId,
      assignmentId: item.assignmentId,
      title: item.title,
      type: item.type,
      max: item.max,
      moduleTitle: m?.module.title ?? "",
      questionCount: parseQuestions(m?.assignment?.questions)?.length ?? 0,
      submitted,
      totalStudents: gb.totalStudents,
      ungraded,
      // Clamp ≥ 0: học sinh rời lớp sau khi đã nộp làm hiệu số này âm.
      missing: dueAt && dueAt.getTime() < now ? Math.max(0, gb.totalStudents - submitted) : null,
      avgPercent: scored.length
        ? Math.round(scored.reduce((s, v) => s + v, 0) / scored.length)
        : null,
      dueAt,
      highRisk: cells.filter((c) => c?.integrity?.risk === "high").length,
    };
  });
}
