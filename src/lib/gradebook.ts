import "server-only";
import { Prisma } from "@prisma/client";
import { getClassMemberIds } from "./class-roster";
import { resolveDueAt, type ClassOverride } from "./class-schedule-core";
import { prisma } from "./prisma";
import { sanitizeExcelText } from "./spreadsheet-sanitize";
import type { ProctorReport } from "./quiz-proctor";
import { resolveAudioMaxPlays } from "./quiz-audio-plays";

/**
 * Per-course gradebook builder (Phase 11, D-135). Assembles a students × graded-
 * items matrix from two score sources:
 *   - QUIZ lessons      → the learner's BEST attempt score (percentage, QuizAttempt)
 *   - ASSIGNMENT lessons → the learner's submission grade (points, Submission)
 * Shared by the JSON gradebook route and the CSV export. Students are optionally
 * scoped to a page (teacher view paginates; a student sees only their own row).
 */

export interface GradebookItem {
  lessonId: string;
  assignmentId: string | null;
  title: string;
  type: "QUIZ" | "ASSIGNMENT";
  /** Max value for the cell: 100 for quizzes (percentage), maxPoints for assignments. */
  max: number;
}

export interface GradebookCell {
  /** null = not attempted/submitted. */
  score: number | null;
  status?: "SUBMITTED" | "GRADED" | "RETURNED";
  /** Quá hạn nộp mà chưa có bài nộp — chỉ xét khi build có `classId` và `now`. */
  missing?: boolean;
  /**
   * Proctoring report from the learner's LATEST graded attempt (D-182). null/absent
   * = the quiz was not proctored. Deliberately the latest, not the best-scoring one:
   * the report describes how an attempt was taken, so it must match a single sitting.
   */
  integrity?: ProctorReport | null;
  /** Thời điểm giáo viên đánh dấu đã xem cảnh báo của chính lần thi này; null = chưa xem. */
  integrityReviewedAt?: Date | null;
  /** id các lượt thi có cảnh báo liêm chính CHƯA xem của (học sinh, bài) — client gửi lại đúng danh sách này khi đánh dấu đã xem. */
  integrityAttemptIds?: string[];
  questionTimes?: Record<string, number> | null;
  /**
   * Audio listening summary for a QUIZ cell (D-251). Cheap aggregate only — the
   * per-play timeline is lazy-loaded by GET /api/courses/[id]/audio-plays, because
   * embedding timestamps for every student × question would bloat this payload for
   * the sake of one chip.
   *
   * `exhausted` counts a question where ANY row reached the budget, and `exceeded`
   * is true when any row ran PAST it — the grant route increments before checking
   * the ceiling, so an over-budget count means the learner kept trying.
   */
  audio?: { limited: number; exhausted: number; exceeded: boolean } | null;
}

export interface GradebookStudent {
  user: { id: string; name: string; email: string; image: string | null };
  cells: Record<string, GradebookCell>; // keyed by lessonId
}

export interface Gradebook {
  items: GradebookItem[];
  students: GradebookStudent[];
  totalStudents: number;
}

/** The ordered list of graded items (QUIZ + ASSIGNMENT) in a course. */
export async function getGradebookItems(courseId: string): Promise<GradebookItem[]> {
  const lessons = await prisma.lesson.findMany({
    where: { module: { courseId }, type: { in: ["QUIZ", "ASSIGNMENT"] } },
    select: {
      id: true,
      title: true,
      type: true,
      sortOrder: true,
      module: { select: { sortOrder: true } },
      section: { select: { sortOrder: true } },
      assignment: { select: { id: true, maxPoints: true } },
    },
  });
  return lessons
    .sort(
      (a, b) =>
        a.module.sortOrder - b.module.sortOrder ||
        (a.section?.sortOrder ?? -1) - (b.section?.sortOrder ?? -1) ||
        a.sortOrder - b.sortOrder,
    )
    .map((l) => ({
      lessonId: l.id,
      assignmentId: l.assignment?.id ?? null,
      title: l.title,
      type: l.type as "QUIZ" | "ASSIGNMENT",
      max: l.type === "ASSIGNMENT" ? (l.assignment?.maxPoints ?? 100) : 100,
    }));
}

/**
 * Build the gradebook. When `userIds` is given, only those students' rows are
 * scored (used both for the teacher's paginated page and a single student's row).
 * `totalStudents` always reflects the full scoped count for pagination.
 *
 * With `classId`, students come from `ClassMembership` (deduped) — not Enrollment
 * (§3.3). Without it, keep the Enrollment path for backward compatibility.
 */
export async function buildGradebook(
  courseId: string,
  opts: {
    classId?: string;
    userIds?: string[];
    skip?: number;
    take?: number;
    now?: Date;
    /** Dùng cho hồ sơ một học sinh đã rời lớp — lấy đúng `userIds` truyền vào, không lọc lại theo thành viên hiện tại của lớp. */
    keepLeft?: boolean;
  } = {},
): Promise<Gradebook> {
  const items = await getGradebookItems(courseId);

  // ClassMembership intentionally has no FK to User ⇒ two-step load.
  let students: { id: string; name: string; email: string; image: string | null }[];
  let totalStudents: number;

  if (opts.classId) {
    const memberIds = await getClassMemberIds(opts.classId);
    const scoped = opts.userIds
      ? opts.keepLeft
        ? opts.userIds
        : memberIds.filter((id) => opts.userIds!.includes(id))
      : memberIds;
    totalStudents = memberIds.length;
    const rows = scoped.length
      ? await prisma.user.findMany({
          where: { id: { in: scoped } },
          select: { id: true, name: true, email: true, image: true },
          orderBy: { name: "asc" },
          ...(opts.skip != null ? { skip: opts.skip } : {}),
          ...(opts.take != null ? { take: opts.take } : {}),
        })
      : [];
    // Prisma `name` is nullable; GradebookStudent keeps `string` for the UI.
    students = rows.map((u) => ({
      id: u.id,
      name: u.name ?? "",
      email: u.email,
      image: u.image,
    }));
  } else {
    totalStudents = await prisma.enrollment.count({ where: { courseId } });
    const enrollments = await prisma.enrollment.findMany({
      where: { courseId, ...(opts.userIds ? { userId: { in: opts.userIds } } : {}) },
      select: { user: { select: { id: true, name: true, email: true, image: true } } },
      orderBy: { user: { name: "asc" } },
      ...(opts.skip != null ? { skip: opts.skip } : {}),
      ...(opts.take != null ? { take: opts.take } : {}),
    });
    students = enrollments.map((e) => ({
      id: e.user.id,
      name: e.user.name ?? "",
      email: e.user.email,
      image: e.user.image,
    }));
  }
  const studentIds = students.map((s) => s.id);
  if (studentIds.length === 0 || items.length === 0) {
    return { items, students: students.map((u) => ({ user: u, cells: {} })), totalStudents };
  }

  const quizLessonIds = items.filter((i) => i.type === "QUIZ").map((i) => i.lessonId);
  const assignmentIds = items
    .filter((i) => i.type === "ASSIGNMENT" && i.assignmentId)
    .map((i) => i.assignmentId as string);
  const assignmentLessonIds = items.filter((i) => i.type === "ASSIGNMENT").map((i) => i.lessonId);

  // `missing` chỉ tính khi biết lớp và mốc thời gian so sánh.
  const trackMissing = Boolean(opts.classId && opts.now && assignmentLessonIds.length > 0);
  const dueByAssignmentId = new Map<string, Date | null>();
  const overrideByLessonId = new Map<string, ClassOverride>();
  if (trackMissing && opts.classId) {
    const [assignmentDues, dueOverrides] = await Promise.all([
      prisma.assignment.findMany({
        where: { id: { in: assignmentIds } },
        select: { id: true, dueAt: true },
      }),
      prisma.classScheduleOverride.findMany({
        where: { classId: opts.classId, lessonId: { in: assignmentLessonIds }, dueSet: true },
        select: { lessonId: true, dueSet: true, dueAt: true },
      }),
    ]);
    for (const a of assignmentDues) dueByAssignmentId.set(a.id, a.dueAt);
    for (const o of dueOverrides) {
      if (!o.lessonId) continue;
      // resolveDueAt chỉ đọc dueSet/dueAt nhưng tham số của nó là ClassOverride đầy đủ.
      overrideByLessonId.set(o.lessonId, {
        windowSet: false,
        availableFrom: null,
        availableUntil: null,
        dueSet: o.dueSet,
        dueAt: o.dueAt,
        passwordSet: false,
        passwordHash: null,
      });
    }
  }

  // Best quiz score per (user, lesson).
  const quizAgg = quizLessonIds.length
    ? await prisma.quizAttempt.groupBy({
        by: ["userId", "lessonId"],
        where: { userId: { in: studentIds }, lessonId: { in: quizLessonIds } },
        _max: { score: true },
      })
    : [];
  const quizByUserLesson = new Map<string, number>();
  for (const q of quizAgg) {
    if (q._max.score != null) quizByUserLesson.set(`${q.userId}:${q.lessonId}`, q._max.score);
  }

  // Proctoring report from the LATEST graded attempt per (user, lesson) (D-182).
  // Separate from the best-score aggregate above: a report describes one sitting, so
  // it must not be mixed with a score drawn from a different attempt.
  const proctoredAttempts = quizLessonIds.length
    ? await prisma.quizAttempt.findMany({
        where: {
          userId: { in: studentIds },
          lessonId: { in: quizLessonIds },
          score: { not: null },
          integrity: { not: Prisma.DbNull },
        },
        select: {
          id: true,
          userId: true,
          lessonId: true,
          integrity: true,
          questionTimes: true,
          integrityReviewedAt: true,
        },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const reportByUserLesson = new Map<
    string,
    {
      integrity: ProctorReport;
      questionTimes: Record<string, number> | null;
      integrityReviewedAt: Date | null;
    }
  >();
  // id các lượt thi CHƯA xem cảnh báo, gom theo (học sinh, bài). Client gửi lại
  // đúng danh sách này khi đánh dấu đã xem.
  const unreviewedIdsByUserLesson = new Map<string, string[]>();
  for (const a of proctoredAttempts) {
    const key = `${a.userId}:${a.lessonId}`;
    if (a.integrityReviewedAt == null) {
      const ids = unreviewedIdsByUserLesson.get(key) ?? [];
      ids.push(a.id);
      unreviewedIdsByUserLesson.set(key, ids);
    }
    // Ordered newest-first, so the first hit for a key IS the latest attempt.
    if (reportByUserLesson.has(key)) continue;
    reportByUserLesson.set(key, {
      integrity: a.integrity as unknown as ProctorReport,
      questionTimes: (a.questionTimes as unknown as Record<string, number> | null) ?? null,
      integrityReviewedAt: a.integrityReviewedAt ?? null,
    });
  }

  // Audio listening aggregate per (user, lesson) (D-251). Two queries for the whole
  // page: the questions that HAVE a budget, and the learners' counters.
  const audioQuestions = quizLessonIds.length
    ? await prisma.question.findMany({
        where: { quiz: { lessonId: { in: quizLessonIds } }, mediaKind: "AUDIO" },
        select: { id: true, data: true, quiz: { select: { lessonId: true } } },
      })
    : [];
  const budgetByQuestion = new Map<string, { lessonId: string; maxPlays: number }>();
  for (const q of audioQuestions) {
    const maxPlays = resolveAudioMaxPlays(q.data);
    // maxPlays 0 = unlimited: the grant route never writes a row for it, so it is
    // not part of any "3/5 exhausted" count.
    if (maxPlays > 0) budgetByQuestion.set(q.id, { lessonId: q.quiz.lessonId, maxPlays });
  }

  const limitedByLesson = new Map<string, number>();
  for (const { lessonId } of budgetByQuestion.values()) {
    limitedByLesson.set(lessonId, (limitedByLesson.get(lessonId) ?? 0) + 1);
  }

  const playRows = budgetByQuestion.size
    ? await prisma.quizAudioPlay.findMany({
        where: { userId: { in: studentIds }, questionId: { in: [...budgetByQuestion.keys()] } },
        select: { userId: true, questionId: true, plays: true },
      })
    : [];
  // Per (user, lesson): which budgeted questions were exhausted, and did any run past.
  const audioByUserLesson = new Map<string, { exhausted: Set<string>; exceeded: boolean }>();
  for (const row of playRows) {
    const budget = budgetByQuestion.get(row.questionId);
    if (!budget) continue;
    const key = `${row.userId}:${budget.lessonId}`;
    const acc = audioByUserLesson.get(key) ?? { exhausted: new Set<string>(), exceeded: false };
    if (row.plays >= budget.maxPlays) acc.exhausted.add(row.questionId);
    if (row.plays > budget.maxPlays) acc.exceeded = true;
    audioByUserLesson.set(key, acc);
  }

  // Submission grade + status per (user, assignment).
  const subs = assignmentIds.length
    ? await prisma.submission.findMany({
        where: { userId: { in: studentIds }, assignmentId: { in: assignmentIds } },
        select: { userId: true, assignmentId: true, grade: true, status: true },
      })
    : [];
  const subByUserAssignment = new Map<
    string,
    { grade: number | null; status: GradebookCell["status"] }
  >();
  for (const s of subs) {
    subByUserAssignment.set(`${s.userId}:${s.assignmentId}`, { grade: s.grade, status: s.status });
  }

  const rows: GradebookStudent[] = students.map((u) => {
    const cells: Record<string, GradebookCell> = {};
    for (const item of items) {
      if (item.type === "QUIZ") {
        const score = quizByUserLesson.get(`${u.id}:${item.lessonId}`);
        const report = reportByUserLesson.get(`${u.id}:${item.lessonId}`);
        const audioAcc = audioByUserLesson.get(`${u.id}:${item.lessonId}`);
        cells[item.lessonId] = {
          score: score ?? null,
          integrity: report?.integrity ?? null,
          questionTimes: report?.questionTimes ?? null,
          integrityReviewedAt: report?.integrityReviewedAt ?? null,
          integrityAttemptIds: unreviewedIdsByUserLesson.get(`${u.id}:${item.lessonId}`) ?? [],
          audio: {
            limited: limitedByLesson.get(item.lessonId) ?? 0,
            exhausted: audioAcc?.exhausted.size ?? 0,
            exceeded: audioAcc?.exceeded ?? false,
          },
        };
      } else {
        const sub = item.assignmentId
          ? subByUserAssignment.get(`${u.id}:${item.assignmentId}`)
          : undefined;
        const cell: GradebookCell = { score: sub?.grade ?? null, status: sub?.status };
        if (trackMissing && !sub && opts.now) {
          const baseDue = item.assignmentId
            ? (dueByAssignmentId.get(item.assignmentId) ?? null)
            : null;
          const due = resolveDueAt(baseDue, overrideByLessonId.get(item.lessonId) ?? null);
          // Override dueSet + dueAt null = lớp không có hạn ⇒ không bao giờ missing.
          if (due != null && due < opts.now) cell.missing = true;
        }
        cells[item.lessonId] = cell;
      }
    }
    return { user: u, cells };
  });

  return { items, students: rows, totalStudents };
}

/**
 * Đếm bài nộp đang chờ chấm của MỘT lớp trong MỘT khóa. Lọc theo `courseId` là bắt buộc:
 * một học viên có thể học hai khóa của cùng giáo viên, bài của khóa kia không được tính.
 */
export async function getClassPendingGrading(
  courseId: string,
  classId: string,
): Promise<{ count: number; firstLessonId: string | null }> {
  const memberIds = await getClassMemberIds(classId);
  if (memberIds.length === 0) return { count: 0, firstLessonId: null };
  const where: Prisma.SubmissionWhereInput = {
    status: "SUBMITTED",
    userId: { in: memberIds },
    assignment: { lesson: { module: { courseId } } },
  };
  const count = await prisma.submission.count({ where });
  const first = await prisma.submission.findFirst({
    where,
    orderBy: { submittedAt: "asc" },
    select: { assignment: { select: { lessonId: true } } },
  });
  return { count, firstLessonId: first?.assignment.lessonId ?? null };
}

/** Render a gradebook as CSV (students × items + a header row). */
export function gradebookToCsv(gb: Gradebook): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    "Student",
    "Email",
    ...gb.items.map((i) => `${sanitizeExcelText(i.title)} (/${i.max})`),
  ];
  const lines = [header.map(esc).join(",")];
  for (const row of gb.students) {
    const cells = gb.items.map((i) => {
      const c = row.cells[i.lessonId];
      return c?.score != null ? c.score : "";
    });
    lines.push(
      [
        esc(sanitizeExcelText(row.user.name)),
        esc(sanitizeExcelText(row.user.email)),
        ...cells.map(esc),
      ].join(","),
    );
  }
  return lines.join("\n");
}
