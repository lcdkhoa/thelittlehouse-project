import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import type { ProctorReport } from "./quiz-proctor";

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
  /**
   * Proctoring report from the learner's LATEST graded attempt (D-182). null/absent
   * = the quiz was not proctored. Deliberately the latest, not the best-scoring one:
   * the report describes how an attempt was taken, so it must match a single sitting.
   */
  integrity?: ProctorReport | null;
  questionTimes?: Record<string, number> | null;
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
 * `totalStudents` always reflects the full enrolled count for pagination.
 */
export async function buildGradebook(
  courseId: string,
  opts: { userIds?: string[]; skip?: number; take?: number } = {},
): Promise<Gradebook> {
  const items = await getGradebookItems(courseId);

  const totalStudents = await prisma.enrollment.count({ where: { courseId } });
  const enrollments = await prisma.enrollment.findMany({
    where: { courseId, ...(opts.userIds ? { userId: { in: opts.userIds } } : {}) },
    select: { user: { select: { id: true, name: true, email: true, image: true } } },
    orderBy: { user: { name: "asc" } },
    ...(opts.skip != null ? { skip: opts.skip } : {}),
    ...(opts.take != null ? { take: opts.take } : {}),
  });
  const students = enrollments.map((e) => e.user);
  const studentIds = students.map((s) => s.id);
  if (studentIds.length === 0 || items.length === 0) {
    return { items, students: students.map((u) => ({ user: u, cells: {} })), totalStudents };
  }

  const quizLessonIds = items.filter((i) => i.type === "QUIZ").map((i) => i.lessonId);
  const assignmentIds = items
    .filter((i) => i.type === "ASSIGNMENT" && i.assignmentId)
    .map((i) => i.assignmentId as string);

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
        select: { userId: true, lessonId: true, integrity: true, questionTimes: true },
        orderBy: { createdAt: "desc" },
      })
    : [];
  const reportByUserLesson = new Map<
    string,
    { integrity: ProctorReport; questionTimes: Record<string, number> | null }
  >();
  for (const a of proctoredAttempts) {
    const key = `${a.userId}:${a.lessonId}`;
    // Ordered newest-first, so the first hit for a key IS the latest attempt.
    if (reportByUserLesson.has(key)) continue;
    reportByUserLesson.set(key, {
      integrity: a.integrity as unknown as ProctorReport,
      questionTimes: (a.questionTimes as unknown as Record<string, number> | null) ?? null,
    });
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
        cells[item.lessonId] = {
          score: score ?? null,
          integrity: report?.integrity ?? null,
          questionTimes: report?.questionTimes ?? null,
        };
      } else {
        const sub = item.assignmentId
          ? subByUserAssignment.get(`${u.id}:${item.assignmentId}`)
          : undefined;
        cells[item.lessonId] = { score: sub?.grade ?? null, status: sub?.status };
      }
    }
    return { user: u, cells };
  });

  return { items, students: rows, totalStudents };
}

/** Render a gradebook as CSV (students × items + a header row). */
export function gradebookToCsv(gb: Gradebook): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["Student", "Email", ...gb.items.map((i) => `${i.title} (/${i.max})`)];
  const lines = [header.map(esc).join(",")];
  for (const row of gb.students) {
    const cells = gb.items.map((i) => {
      const c = row.cells[i.lessonId];
      return c?.score != null ? c.score : "";
    });
    lines.push([esc(row.user.name), esc(row.user.email), ...cells.map(esc)].join(","));
  }
  return lines.join("\n");
}
