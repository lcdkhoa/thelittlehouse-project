import "server-only";
import { Prisma } from "@prisma/client";
import { parseQuestions } from "./assignment-questions";
import { getClassMemberIds, getManagedMemberIds } from "./class-roster";
import { loadClassOverrides } from "./class-schedule";
import { applyLockOverride, NO_OVERRIDES, resolveDueAt } from "./class-schedule-core";
import { getCourseProgress } from "./course-progress";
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

/**
 * Đ9: chỉ thành viên lớp MANAGED mới vào hàng chờ chấm / chip tồn đọng.
 * Trả `[]` khi khóa không có lớp MANAGED nào ⇒ caller short-circuit (không
 * truy vấn submission).
 */
export async function managedUserIdsForHub(user: HubUser, courseId?: string): Promise<string[]> {
  if (courseId) return getManagedMemberIds(courseId);

  const courses = await prisma.course.findMany({
    where: teacherCourseScope(user),
    select: { id: true },
  });
  if (!courses.length) return [];
  const nested = await Promise.all(courses.map((c) => getManagedMemberIds(c.id)));
  return [...new Set(nested.flat())];
}

/**
 * Phạm vi bài nộp của hàng đợi chấm: mỗi khoá một nhánh (thành viên MANAGED của CHÍNH khoá đó × khoá đó).
 * Lọc theo cặp (khoá, học sinh) — không gộp phẳng thành viên các khoá (D-441, sửa nợ D-438).
 * null = không có thành viên nào ⇒ hàng đợi rỗng.
 */
export async function managedSubmissionScope(
  user: HubUser,
  courseId?: string,
): Promise<Prisma.SubmissionWhereInput | null> {
  const courses = courseId
    ? [courseId]
    : (await prisma.course.findMany({ where: teacherCourseScope(user), select: { id: true } })).map(
        (c) => c.id,
      );
  if (!courses.length) return null;

  const perCourse = await Promise.all(
    courses.map(async (id) => ({ id, members: await getManagedMemberIds(id) })),
  );
  const branches = perCourse.filter((b) => b.members.length > 0);
  if (!branches.length) return null;

  return {
    OR: branches.map((b) => ({
      userId: { in: b.members },
      assignment: { lesson: { module: { courseId: b.id } } },
    })),
  };
}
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
  opts: {
    courseId?: string;
    take?: number;
    skip?: number;
    /** Bỏ trống = cả SUBMITTED lẫn RETURNED. */
    status?: "SUBMITTED" | "RETURNED";
  } = {},
): Promise<QueueItem[]> {
  const scope = await managedSubmissionScope(user, opts.courseId);
  if (!scope) return [];

  const rows = await prisma.submission.findMany({
    where: {
      status: opts.status ?? PENDING_STATUSES,
      // Giữ thêm courseFilter: vừa giới hạn khoá, vừa ép phạm vi giáo viên.
      AND: [
        scope,
        { assignment: { lesson: { module: { course: courseFilter(user, opts.courseId) } } } },
      ],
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
  courseIdOrOpts?: string | { scope?: Prisma.SubmissionWhereInput | null },
  opts?: { scope?: Prisma.SubmissionWhereInput | null },
): Promise<{ submitted: number; returned: number; total: number }> {
  const courseId = typeof courseIdOrOpts === "string" ? courseIdOrOpts : undefined;
  const options =
    typeof courseIdOrOpts === "object" && courseIdOrOpts !== null ? courseIdOrOpts : opts;
  const scope =
    options && "scope" in options ? options.scope : await managedSubmissionScope(user, courseId);
  if (!scope) return { submitted: 0, returned: 0, total: 0 };

  const groups = await prisma.submission.groupBy({
    by: ["status"],
    where: {
      status: PENDING_STATUSES,
      // Giữ thêm courseFilter: ép đúng phạm vi giáo viên.
      AND: [
        scope,
        { assignment: { lesson: { module: { course: courseFilter(user, courseId) } } } },
      ],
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
export async function getPendingCountByCourse(
  user: HubUser,
  /** Bỏ trống = cả SUBMITTED lẫn RETURNED. Trang tổng truyền SUBMITTED để khớp hộp thư. */
  opts: { status?: "SUBMITTED" | "RETURNED" } = {},
): Promise<Map<string, number>> {
  const scope = await managedSubmissionScope(user);
  const out = new Map<string, number>();
  if (!scope) return out;

  const groups = await prisma.submission.groupBy({
    by: ["assignmentId"],
    where: {
      status: opts.status ?? PENDING_STATUSES,
      // Giữ thêm phạm vi giáo viên cho chắc.
      AND: [scope, { assignment: { lesson: { module: { course: teacherCourseScope(user) } } } }],
    },
    _count: { _all: true },
  });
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

/** Kiểm tra giáo viên có khoá học nào trong phạm vi quản lý không. */
export async function hasTeacherCourses(user: HubUser): Promise<boolean> {
  const count = await prisma.course.count({
    where: teacherCourseScope(user),
  });
  return count > 0;
}

export interface SubmittedLessonQueueItem {
  lessonId: string;
  lessonTitle: string;
  courseId: string;
  courseTitle: string;
  count: number;
  oldestSubmittedAt: Date;
}

/**
 * Danh sách bài học có bài nộp SUBMITTED, gom theo bài học, sắp xếp bài nộp cũ nhất lên đầu.
 * Assignment.lessonId là @unique nên gom theo assignmentId = gom theo bài.
 * Tối đa `take` bài học (mặc định 5).
 */
export async function getSubmittedLessonsQueue(
  user: HubUser,
  opts: { take?: number; scope?: Prisma.SubmissionWhereInput | null } = {},
): Promise<SubmittedLessonQueueItem[]> {
  const scope = "scope" in opts ? opts.scope : await managedSubmissionScope(user);
  if (!scope) return [];

  const groups = await prisma.submission.groupBy({
    by: ["assignmentId"],
    where: {
      status: "SUBMITTED",
      // Giữ thêm phạm vi giáo viên cho chắc.
      AND: [scope, { assignment: { lesson: { module: { course: teacherCourseScope(user) } } } }],
    },
    _count: { _all: true },
    _min: { submittedAt: true },
  });

  if (!groups.length) return [];

  const sorted = groups
    .filter((g) => g._min.submittedAt !== null)
    .sort((a, b) => a._min.submittedAt!.getTime() - b._min.submittedAt!.getTime())
    .slice(0, opts.take ?? 5);

  if (!sorted.length) return [];

  const assignments = await prisma.assignment.findMany({
    where: { id: { in: sorted.map((g) => g.assignmentId) } },
    select: {
      id: true,
      lesson: {
        select: {
          id: true,
          title: true,
          module: {
            select: {
              course: {
                select: { id: true, title: true },
              },
            },
          },
        },
      },
    },
  });

  const assignmentMap = new Map(assignments.map((a) => [a.id, a]));

  const result: SubmittedLessonQueueItem[] = [];
  for (const g of sorted) {
    const a = assignmentMap.get(g.assignmentId);
    if (!a) continue;
    result.push({
      lessonId: a.lesson.id,
      lessonTitle: a.lesson.title,
      courseId: a.lesson.module.course.id,
      courseTitle: a.lesson.module.course.title,
      count: g._count._all,
      oldestSubmittedAt: g._min.submittedAt!,
    });
  }

  return result;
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
  /** INTEGRITY: id của mọi lượt thi rủi ro cao chưa xem — client gửi lại khi đánh dấu đã xem. */
  attemptIds?: string[];
}

/**
 * Trần quét. `QuizAttempt.integrity` là Json nên mức rủi ro phải lọc ở JS; giới hạn
 * này giữ cho một giáo viên rất nhiều lớp không kéo về vô hạn bản ghi. Quét theo
 * thứ tự mới nhất trước, nên khi chạm trần thì thứ bị bỏ là các lượt thi cũ nhất.
 */
const ATTENTION_SCAN_CAP = 500;

export interface OverdueClassBatch {
  classId: string;
  due: Date;
  members: string[];
}

/**
 * Tính các nhóm học sinh theo từng lớp MANAGED đã quá hạn nộp bài.
 * Dùng CHUNG luật giữa `getAttentionItems` và `getOverdueStudentsForLesson` (D-433).
 */
export function resolveOverdueBatches(
  assignment: {
    dueAt: Date | null;
    lesson: {
      classOverrides: { classId: string; dueAt: Date | null }[];
    };
  },
  managedClasses: { id: string; courseId: string; status: string }[],
  courseId: string,
  membersByClass: Map<string, string[]>,
  now: Date,
): OverdueClassBatch[] {
  const dueByClass = new Map(assignment.lesson.classOverrides.map((o) => [o.classId, o.dueAt]));
  const counted = new Set<string>();
  const batches: OverdueClassBatch[] = [];

  for (const c of managedClasses) {
    if (c.courseId !== courseId) continue;
    const due = dueByClass.has(c.id) ? (dueByClass.get(c.id) ?? null) : assignment.dueAt;
    if (!due || due >= now) continue;
    const members = (membersByClass.get(c.id) ?? []).filter((u) => !counted.has(u));
    if (members.length === 0) continue;
    members.forEach((u) => counted.add(u));
    batches.push({ classId: c.id, due, members });
  }

  return batches;
}

/**
 * (d) cảnh báo liêm chính + (e) quá hạn chưa nộp.
 *
 * (e) ở đây CHỈ là con số gộp: `count(enrollment) − count(submission)`. Danh sách tên
 * ai chưa nộp chỉ tính ở tầng 2, khi đã khoanh vào đúng một khóa.
 */
export async function getAttentionItems(
  user: HubUser,
  optsOrNow: { courseId?: string; now?: Date } | Date = {},
  nowArg?: Date,
): Promise<AttentionItem[]> {
  const opts = optsOrNow instanceof Date ? {} : optsOrNow;
  const now = (optsOrNow instanceof Date ? optsOrNow : (nowArg ?? opts.now)) ?? new Date();
  const course = courseFilter(user, opts.courseId);

  // ── (d) Liêm chính ────────────────────────────────────────────────────────
  const attempts = await prisma.quizAttempt.findMany({
    where: {
      score: { not: null },
      integrity: { not: Prisma.DbNull },
      // Chỉ cảnh báo chưa được xem lại (D-441).
      integrityReviewedAt: null,
      lesson: { module: { course } },
    },
    orderBy: { createdAt: "desc" },
    take: ATTENTION_SCAN_CAP,
    select: {
      id: true,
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

  type IntegrityAcc = AttentionItem & { users: Set<string>; attemptIds: string[] };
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
      attemptIds: [],
      users: new Set<string>(),
    };
    // Gom đủ id của MỌI lượt rủi ro cao (kể cả lượt thi lại của cùng một em) để client gửi lại.
    acc.attemptIds.push(a.id);
    // Một học sinh thi lại nhiều lần vẫn chỉ là MỘT người cần xem lại.
    if (!acc.users.has(a.userId)) {
      acc.users.add(a.userId);
      acc.count += 1;
      acc.awayCount = (acc.awayCount ?? 0) + (report.awayCount ?? 0);
      acc.copyCount = (acc.copyCount ?? 0) + (report.copyCount ?? 0);
    }
    integrityByLesson.set(key, acc);
  }

  // ── (e) Quá hạn chưa nộp — per (assignment, MANAGED class) since phase 3 ─────
  // §13.8 luật 2 vẫn giữ: `enrolled` và `submissions` cùng phạm vi thành viên LỚP.
  const overdueAssignments = await prisma.assignment.findMany({
    where: {
      lesson: { module: { course } },
      OR: [
        { dueAt: { lt: now } },
        { lesson: { classOverrides: { some: { dueSet: true, dueAt: { lt: now } } } } },
      ],
    },
    take: ATTENTION_SCAN_CAP,
    select: {
      id: true,
      dueAt: true,
      lesson: {
        select: {
          id: true,
          title: true,
          module: { select: { course: { select: { id: true, title: true } } } },
          classOverrides: { where: { dueSet: true }, select: { classId: true, dueAt: true } },
        },
      },
    },
  });

  const overdueCourseIds = [...new Set(overdueAssignments.map((a) => a.lesson.module.course.id))];
  const managedClasses =
    overdueCourseIds.length > 0
      ? await prisma.class.findMany({
          where: { courseId: { in: overdueCourseIds }, kind: "MANAGED", status: "ACTIVE" },
          select: { id: true, courseId: true, status: true },
        })
      : [];
  // Chỉ lớp ACTIVE — khớp danh sách nhắc nộp (`getOverdueStudentsForLesson`).
  const membersByClass = new Map<string, string[]>();
  await Promise.all(
    managedClasses.map(async (c) => {
      membersByClass.set(c.id, await getClassMemberIds(c.id));
    }),
  );

  const overdue: AttentionItem[] = [];
  for (const a of overdueAssignments) {
    const courseId = a.lesson.module.course.id;
    const batches = resolveOverdueBatches(a, managedClasses, courseId, membersByClass, now);
    let missing = 0;
    let total = 0;
    let earliest: Date | null = null;
    for (const b of batches) {
      const submitted = await prisma.submission.count({
        where: { assignmentId: a.id, userId: { in: b.members } },
      });
      missing += Math.max(0, b.members.length - submitted);
      total += b.members.length;
      if (!earliest || b.due < earliest) earliest = b.due;
    }
    if (missing === 0) continue;
    overdue.push({
      kind: "OVERDUE",
      courseId,
      courseTitle: a.lesson.module.course.title,
      lessonId: a.lesson.id,
      lessonTitle: a.lesson.title,
      count: missing,
      totalStudents: total,
      dueAt: earliest,
    });
  }

  // Rủi ro trước (cần mắt người), rồi tới bài quá hạn lâu nhất.
  const integrity: AttentionItem[] = [...integrityByLesson.values()].map(
    ({ users: _users, ...rest }) => rest,
  );
  overdue.sort((x, y) => (x.dueAt?.getTime() ?? 0) - (y.dueAt?.getTime() ?? 0));
  return [...integrity, ...overdue];
}

export interface OverdueStudent {
  userId: string;
  name: string | null;
  dueAt: Date;
}

/**
 * Danh sách học sinh của các lớp MANAGED đang ACTIVE quá hạn nộp một bài tập (D-433).
 * Dùng CHUNG luật với `getAttentionItems` qua `resolveOverdueBatches`.
 */
export async function getOverdueStudentsForLesson(
  user: HubUser,
  lessonId: string,
  now: Date,
): Promise<OverdueStudent[]> {
  const assignment = await prisma.assignment.findFirst({
    where: {
      lessonId,
      lesson: {
        module: {
          course: courseFilter(user),
        },
      },
    },
    select: {
      id: true,
      dueAt: true,
      lesson: {
        select: {
          id: true,
          module: { select: { courseId: true } },
          classOverrides: {
            where: { dueSet: true },
            select: { classId: true, dueAt: true },
          },
        },
      },
    },
  });
  if (!assignment) return [];

  const courseId = assignment.lesson.module.courseId;
  const managedClasses = await prisma.class.findMany({
    where: { courseId, kind: "MANAGED", status: "ACTIVE" },
    select: { id: true, courseId: true, status: true },
  });

  const membersByClass = new Map<string, string[]>();
  await Promise.all(
    managedClasses.map(async (c) => {
      membersByClass.set(c.id, await getClassMemberIds(c.id));
    }),
  );

  const batches = resolveOverdueBatches(assignment, managedClasses, courseId, membersByClass, now);
  const userDueMap = new Map<string, Date>();
  for (const b of batches) {
    for (const u of b.members) {
      userDueMap.set(u, b.due);
    }
  }
  if (userDueMap.size === 0) return [];

  const candidateIds = [...userDueMap.keys()];
  const submissions = await prisma.submission.findMany({
    where: {
      assignmentId: assignment.id,
      userId: { in: candidateIds },
    },
    select: { userId: true },
  });
  const submittedSet = new Set(submissions.map((s) => s.userId));
  const missingUserIds = candidateIds.filter((u) => !submittedSet.has(u));
  if (missingUserIds.length === 0) return [];

  const users = await prisma.user.findMany({
    where: { id: { in: missingUserIds } },
    select: { id: true, name: true },
  });
  const userMap = new Map(users.map((u) => [u.id, u.name]));

  return missingUserIds.map((userId) => ({
    userId,
    name: userMap.get(userId) ?? null,
    dueAt: userDueMap.get(userId)!,
  }));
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
export async function getCourseLessonStats(
  courseId: string,
  opts?: { classId?: string },
): Promise<LessonStat[]> {
  const [gb, meta, overrides] = await Promise.all([
    buildGradebook(courseId, opts?.classId ? { classId: opts.classId } : {}),
    prisma.lesson.findMany({
      where: { module: { courseId }, type: { in: ["QUIZ", "ASSIGNMENT"] } },
      select: {
        id: true,
        module: { select: { title: true } },
        assignment: { select: { dueAt: true, questions: true } },
      },
    }),
    opts?.classId ? loadClassOverrides(opts.classId) : Promise.resolve(NO_OVERRIDES),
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
    const dueAt = resolveDueAt(m?.assignment?.dueAt ?? null, overrides.get(item.lessonId));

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
      // Chỉ xét lượt mới nhất của mỗi em (theo sổ điểm); hộp việc đếm mọi lượt rủi ro cao chưa xem — hai con số có thể khác.
      highRisk: cells.filter((c) => c?.integrity?.risk === "high" && !c?.integrityReviewedAt)
        .length,
    };
  });
}

export interface StudentItemRow {
  lessonId: string;
  title: string;
  type: "QUIZ" | "ASSIGNMENT";
  max: number;
  score: number | null;
  /**
   * GRADED/SUBMITTED/RETURNED đọc từ bài nộp; MISSING = đã quá hạn mà không có gì;
   * LOCKED = chưa tới lượt / chưa mở (hiển thị là "Chưa mở", KHÔNG phải "Chưa nộp").
   */
  status: "GRADED" | "SUBMITTED" | "RETURNED" | "MISSING" | "LOCKED";
}

export interface StudentModuleRow {
  moduleId: string;
  title: string;
  totalLessons: number;
  completedLessons: number;
  /** Module đang bị khoá bằng mật khẩu hoặc lịch mở. */
  locked: boolean;
  state: "DONE" | "CURRENT" | "AHEAD";
}

export interface StudentDetail {
  user: { id: string; name: string; email: string; image: string | null };
  enrolledAt: Date;
  /** true khi học sinh không còn ghi danh nhưng còn thuộc một lớp của khoá. */
  leftCourse: boolean;
  completed: number;
  totalLessons: number;
  avgPercent: number | null;
  pendingForTeacher: number;
  overdueMissing: number;
  items: StudentItemRow[];
  modules: StudentModuleRow[];
}

/**
 * Toàn cảnh một học sinh TRONG PHẠM VI MỘT KHÓA.
 *
 * Riêng tư: mọi truy vấn đều khoá theo `courseId`, nên hoạt động của em đó ở lớp
 * của giáo viên khác không bao giờ lọt sang đây.
 *
 * Trả null khi em đó không ghi danh VÀ không thuộc lớp nào của khoá — trang gọi phải `notFound()`.
 */
export async function getStudentDetail(
  courseId: string,
  userId: string,
): Promise<StudentDetail | null> {
  const enrollment = await prisma.enrollment.findFirst({
    where: { courseId, userId },
    select: {
      enrolledAt: true,
      classId: true,
      class: { select: { kind: true } },
      user: { select: { id: true, name: true, email: true, image: true } },
    },
  });

  let person:
    | {
        id: string;
        name: string | null;
        email: string;
        image: string | null;
      }
    | null
    | undefined = enrollment?.user;
  let enrolledAt: Date;
  let classId: string | null;
  let classKind: string | null;
  let leftCourse = false;

  if (enrollment) {
    enrolledAt = enrollment.enrolledAt;
    classId = enrollment.classId;
    classKind = enrollment.class?.kind ?? null;
  } else {
    // Không còn ghi danh nhưng còn ClassMembership ⇒ giữ em làm hồ sơ (D-440).
    const membership = await prisma.classMembership.findFirst({
      where: { courseId, userId },
      orderBy: { joinedAt: "desc" },
      select: { classId: true, joinedAt: true },
    });
    if (!membership) return null;
    person = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, image: true },
    });
    if (!person) return null;
    const cls = await prisma.class.findUnique({
      where: { id: membership.classId },
      select: { kind: true },
    });
    enrolledAt = membership.joinedAt;
    classId = membership.classId;
    classKind = cls?.kind ?? null;
    leftCourse = true;
  }
  if (!person) return null;

  // The learner's own class decides their schedule; self-paced learners follow the course.
  const classOverrides =
    classKind === "MANAGED" && classId ? await loadClassOverrides(classId) : NO_OVERRIDES;

  const [gb, stats, modules] = await Promise.all([
    leftCourse
      ? // Học sinh đã rời lớp ACTIVE không còn là thành viên hiện tại ⇒ giữ nguyên userIds.
        buildGradebook(courseId, { classId: classId!, userIds: [userId], keepLeft: true })
      : buildGradebook(courseId, { userIds: [userId] }),
    getCourseLessonStats(courseId),
    prisma.module.findMany({
      where: { courseId },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        title: true,
        // Ba cách khoá một module trong schema (prisma/schema.prisma:723-726).
        passwordHash: true,
        availableFrom: true,
        availableUntil: true,
        lessons: { select: { id: true } },
      },
    }),
  ]);

  const cells = gb.students[0]?.cells ?? {};
  const dueByLesson = new Map(stats.map((s) => [s.lessonId, s.dueAt]));
  const lessonIds = modules.flatMap((m) => m.lessons.map((l) => l.id));
  const done = new Set(
    (
      await prisma.lessonProgress.findMany({
        where: { status: "COMPLETED", userId, lessonId: { in: lessonIds } },
        select: { lessonId: true },
      })
    ).map((r) => r.lessonId),
  );

  const now = new Date();
  let currentSeen = false;
  const moduleRows: StudentModuleRow[] = modules.map((m) => {
    const total = m.lessons.length;
    const completedLessons = m.lessons.filter((l) => done.has(l.id)).length;
    const mEff = applyLockOverride(m, classOverrides);
    const locked =
      !!mEff.passwordHash ||
      (!!mEff.availableFrom && mEff.availableFrom > now) ||
      (!!mEff.availableUntil && mEff.availableUntil < now);
    let state: StudentModuleRow["state"];
    if (total > 0 && completedLessons === total) state = "DONE";
    else if (!currentSeen) {
      state = "CURRENT";
      currentSeen = true;
    } else state = "AHEAD";
    return { moduleId: m.id, title: m.title, totalLessons: total, completedLessons, locked, state };
  });

  const items: StudentItemRow[] = gb.items.map((it) => {
    const cell = cells[it.lessonId];
    const due = resolveDueAt(dueByLesson.get(it.lessonId) ?? null, classOverrides.get(it.lessonId));
    let status: StudentItemRow["status"];
    if (cell?.status === "SUBMITTED") status = "SUBMITTED";
    else if (cell?.status === "RETURNED") status = "RETURNED";
    else if (cell?.score != null) status = "GRADED";
    else if (due && due < now) status = "MISSING";
    else status = "LOCKED";
    return {
      lessonId: it.lessonId,
      title: it.title,
      type: it.type,
      max: it.max,
      score: cell?.score ?? null,
      status,
    };
  });

  // Quy về % TRƯỚC rồi mới trung bình: quiz chấm theo phần trăm còn bài tập theo
  // điểm số trên thang riêng, cộng thẳng hai thang sẽ ra số vô nghĩa.
  const pcts = items
    .map((i) => (i.score != null && i.max > 0 ? (i.score / i.max) * 100 : null))
    .filter((v): v is number => v != null);

  return {
    user: {
      id: person.id,
      name: person.name?.trim() || person.email,
      email: person.email,
      image: person.image,
    },
    enrolledAt,
    leftCourse,
    completed: done.size,
    totalLessons: lessonIds.length,
    avgPercent: pcts.length ? Math.round(pcts.reduce((s, v) => s + v, 0) / pcts.length) : null,
    pendingForTeacher: items.filter((i) => i.status === "SUBMITTED" || i.status === "RETURNED")
      .length,
    overdueMissing: items.filter((i) => i.status === "MISSING").length,
    items,
    modules: moduleRows,
  };
}

/** Một học viên khớp tìm kiếm, kèm lớp mà em đó đang học. */
export interface StudentSearchRow {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  courseId: string;
  courseTitle: string;
  currentLesson: string | null;
  completed: number;
  totalLessons: number;
}

/**
 * Tra cứu học viên theo tên/email trên TOÀN BỘ các lớp giáo viên này quản lý —
 * khả năng vốn nằm ở trang `/teach/students` cũ, nay gộp vào tầng 1 của hub
 * (D-283). Đây là thứ tab "Học sinh" của từng lớp không làm được: giáo viên
 * thường chỉ nhớ tên em, không nhớ em học lớp nào.
 *
 * QUYỀN RIÊNG TƯ: mọi truy vấn đều bị chặn bởi `teacherCourseScope`, nên ghi
 * danh/tiến độ của một học viên ở lớp của giáo viên KHÁC không bao giờ lọt ra.
 *
 * Chi phí: có giới hạn `take` và chỉ tính tiến độ cho đúng những em trong trang
 * kết quả (theo từng lớp), đúng nguyên tắc "tầng 1 chỉ dùng phép đếm rẻ" ở đầu
 * file — không dựng ma trận sổ điểm.
 */
export async function searchStudents(
  user: HubUser,
  { q, courseId, take = 20 }: { q: string; courseId?: string; take?: number },
): Promise<StudentSearchRow[]> {
  const needle = q.trim();
  if (!needle) return [];

  const enrollments = await prisma.enrollment.findMany({
    where: {
      course: courseFilter(user, courseId),
      user: {
        OR: [
          { name: { contains: needle, mode: "insensitive" } },
          { email: { contains: needle, mode: "insensitive" } },
        ],
      },
    },
    orderBy: { enrolledAt: "desc" },
    take,
    select: {
      lastLessonId: true,
      user: { select: { id: true, name: true, email: true, image: true } },
      course: { select: { id: true, title: true } },
    },
  });
  if (enrollments.length === 0) return [];

  // Gom theo lớp rồi tính tiến độ một lần cho mỗi lớp, chỉ với các em có mặt
  // trong kết quả — không kéo cả sĩ số của lớp.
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

  // `lastLessonId` trỏ tới bài bất kỳ trong lớp nên phải đọc tên riêng.
  const lessons = await prisma.lesson.findMany({
    where: { module: { courseId: { in: [...usersByCourse.keys()] } } },
    select: { id: true, title: true },
  });
  const titleById = new Map(lessons.map((l) => [l.id, l.title]));

  return enrollments.map((e) => {
    const prog = progressByCourse.get(e.course.id);
    return {
      userId: e.user.id,
      name: e.user.name?.trim() || e.user.email,
      email: e.user.email,
      image: e.user.image,
      courseId: e.course.id,
      courseTitle: e.course.title,
      currentLesson: e.lastLessonId ? (titleById.get(e.lastLessonId) ?? null) : null,
      completed: prog?.byUser.get(e.user.id)?.completed ?? 0,
      totalLessons: prog?.totalLessons ?? 0,
    };
  });
}
