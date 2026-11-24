import type ExcelJS from "exceljs";
import { sortResearchUsers } from "./classroom-excel-research";
import {
  addResearchSheet,
  commonCells,
  finishSheet,
  quizSubmittedAt,
  textCell,
  timeCell,
} from "./research-export-common";
import type { ResearchExportContext, ResearchLesson } from "./research-export-context";
import { prisma } from "./prisma";

type ProgressRow = {
  user: { id: string; name: string | null };
  lesson: ResearchLesson;
  attemptNo: number;
  doneAt: Date | null;
  statusKey: string;
};

type ActivityRow = {
  userId: string;
  lessonId: string;
  firstOpenedAt: Date | null;
  visitCount: number;
  activeSeconds: number;
};

type ProgressStateRow = {
  userId: string;
  lessonId: string;
  status: string;
  completedAt: Date | null;
};

type QuizAttemptRow = {
  userId: string;
  lessonId: string;
  createdAt: Date;
  startedAt: Date | null;
  durationSeconds: number | null;
  passed: boolean | null;
};

type SubmissionRow = {
  id: string;
  assignmentId: string;
  userId: string;
  status: string;
  submittedAt: Date | null;
  grade: number | null;
};

type VersionRow = {
  submissionId: string;
  versionNo: number;
  submittedAt: Date | null;
  grade: number | null;
  gradedAt: Date | null;
};

function isOptional(lesson: ResearchLesson): boolean {
  return lesson.optional || lesson.quiz?.required === false;
}

function fallbackStatus(
  progress: ProgressStateRow | undefined,
  activity: ActivityRow | undefined,
): string {
  if (!progress && !activity) return "itemStatusNotStarted";
  return "itemStatusInProgress";
}

function completionStatus(
  progress: ProgressStateRow | undefined,
  activity: ActivityRow | undefined,
): string {
  if (progress?.status === "COMPLETED") return "itemStatusCompleted";
  return fallbackStatus(progress, activity);
}

/** One row per graded quiz attempt / assignment version / ordinary item (spec 2026-11-24 §7.3). */
export async function addItemProgressSheet(
  wb: ExcelJS.Workbook,
  ctx: ResearchExportContext,
): Promise<void> {
  const sheet = addResearchSheet(wb, ctx.k("sheetItemProgress"), [
    ctx.k("colStudentCode"),
    ctx.k("colHoTen"),
    ctx.k("colClass"),
    ctx.k("colAccountType"),
    ctx.k("colUnit"),
    ctx.k("colItemCode"),
    ctx.k("colItemName"),
    ctx.k("colRequired"),
    ctx.k("colAttemptNo"),
    ctx.k("colFirstOpenedAt"),
    ctx.k("colDoneAt"),
    ctx.k("colDueAt"),
    ctx.k("colItemStatus"),
    ctx.k("colActiveMinutes"),
    ctx.k("colVisitCount"),
  ]);

  const lessonIds = ctx.lessons.map((lesson) => lesson.id);
  const assignmentIds = ctx.lessons.flatMap((lesson) =>
    lesson.assignment ? [lesson.assignment.id] : [],
  );
  const hasMembers = ctx.memberIds.length > 0;

  let progressRows: ProgressStateRow[] = [];
  let activityRows: ActivityRow[] = [];
  let attemptRows: QuizAttemptRow[] = [];
  let submissionRows: SubmissionRow[] = [];
  if (hasMembers && lessonIds.length > 0) {
    [progressRows, activityRows, attemptRows, submissionRows] = await Promise.all([
      prisma.lessonProgress.findMany({
        where: {
          userId: { in: ctx.memberIds },
          lessonId: { in: lessonIds },
        },
        select: { userId: true, lessonId: true, status: true, completedAt: true },
      }),
      prisma.lessonActivity.findMany({
        where: {
          userId: { in: ctx.memberIds },
          lessonId: { in: lessonIds },
        },
        select: {
          userId: true,
          lessonId: true,
          firstOpenedAt: true,
          visitCount: true,
          activeSeconds: true,
        },
      }),
      prisma.quizAttempt.findMany({
        where: {
          userId: { in: ctx.memberIds },
          lessonId: { in: lessonIds },
          score: { not: null },
        },
        select: {
          userId: true,
          lessonId: true,
          createdAt: true,
          startedAt: true,
          durationSeconds: true,
          passed: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      assignmentIds.length > 0
        ? prisma.submission.findMany({
            where: {
              userId: { in: ctx.memberIds },
              assignmentId: { in: assignmentIds },
            },
            select: {
              id: true,
              assignmentId: true,
              userId: true,
              status: true,
              submittedAt: true,
              grade: true,
            },
          })
        : Promise.resolve([] as SubmissionRow[]),
    ]);
  }

  let versionRows: VersionRow[] = [];
  if (submissionRows.length > 0) {
    versionRows = await prisma.submissionVersion.findMany({
      where: { submissionId: { in: submissionRows.map((submission) => submission.id) } },
      select: {
        submissionId: true,
        versionNo: true,
        submittedAt: true,
        grade: true,
        gradedAt: true,
      },
      orderBy: { versionNo: "asc" },
    });
  }

  const progressByKey = new Map<string, ProgressStateRow>();
  for (const row of progressRows) progressByKey.set(`${row.userId}:${row.lessonId}`, row);

  const activityByKey = new Map<string, ActivityRow>();
  for (const row of activityRows) activityByKey.set(`${row.userId}:${row.lessonId}`, row);

  const attemptsByKey = new Map<string, QuizAttemptRow[]>();
  for (const row of attemptRows) {
    const key = `${row.userId}:${row.lessonId}`;
    const list = attemptsByKey.get(key) ?? [];
    list.push(row);
    attemptsByKey.set(key, list);
  }

  const lessonIdByAssignmentId = new Map<string, string>();
  for (const lesson of ctx.lessons) {
    if (lesson.assignment) lessonIdByAssignmentId.set(lesson.assignment.id, lesson.id);
  }

  const submissionsByKey = new Map<string, SubmissionRow[]>();
  for (const row of submissionRows) {
    const lessonId = lessonIdByAssignmentId.get(row.assignmentId);
    if (!lessonId) continue;
    const key = `${row.userId}:${lessonId}`;
    const list = submissionsByKey.get(key) ?? [];
    list.push(row);
    submissionsByKey.set(key, list);
  }

  const versionsBySubmissionId = new Map<string, VersionRow[]>();
  for (const row of versionRows) {
    const list = versionsBySubmissionId.get(row.submissionId) ?? [];
    list.push(row);
    versionsBySubmissionId.set(row.submissionId, list);
  }

  const sortedUsers = sortResearchUsers(ctx);
  const rows: ProgressRow[] = [];
  for (const user of sortedUsers) {
    for (const lesson of ctx.lessons) {
      const key = `${user.id}:${lesson.id}`;
      const progress = progressByKey.get(key);
      const activity = activityByKey.get(key);

      if (lesson.type === "QUIZ") {
        const attempts = attemptsByKey.get(key) ?? [];
        if (attempts.length === 0) {
          rows.push({
            user,
            lesson,
            attemptNo: 1,
            doneAt: null,
            statusKey: fallbackStatus(progress, activity),
          });
        } else {
          attempts.forEach((attempt, index) => {
            rows.push({
              user,
              lesson,
              attemptNo: index + 1,
              doneAt: quizSubmittedAt(attempt),
              statusKey: attempt.passed === true ? "itemStatusCompleted" : "itemStatusGraded",
            });
          });
        }
        continue;
      }

      if (lesson.type === "ASSIGNMENT") {
        const submissions = submissionsByKey.get(key) ?? [];
        if (submissions.length === 0) {
          rows.push({
            user,
            lesson,
            attemptNo: 1,
            doneAt: null,
            statusKey: fallbackStatus(progress, activity),
          });
          continue;
        }
        for (const submission of submissions) {
          const versions = versionsBySubmissionId.get(submission.id) ?? [];
          if (versions.length === 0) {
            const graded = submission.grade !== null || submission.status === "GRADED";
            rows.push({
              user,
              lesson,
              attemptNo: 1,
              doneAt: submission.submittedAt,
              statusKey: graded ? "itemStatusGraded" : "itemStatusSubmitted",
            });
            continue;
          }
          for (const version of versions) {
            const graded = version.grade !== null || version.gradedAt !== null;
            rows.push({
              user,
              lesson,
              attemptNo: version.versionNo,
              doneAt: version.submittedAt,
              statusKey: graded ? "itemStatusGraded" : "itemStatusSubmitted",
            });
          }
        }
        continue;
      }

      rows.push({
        user,
        lesson,
        attemptNo: 1,
        doneAt: progress?.completedAt ?? null,
        statusKey: completionStatus(progress, activity),
      });
    }
  }

  for (const row of rows) {
    const key = `${row.user.id}:${row.lesson.id}`;
    const activity = activityByKey.get(key);
    sheet.addRow([
      ...commonCells(ctx, row.user.id, row.lesson.unit),
      textCell(row.lesson.code),
      textCell(row.lesson.name),
      isOptional(row.lesson) ? ctx.k("valOptional") : ctx.k("valRequired"),
      row.attemptNo,
      timeCell(activity?.firstOpenedAt),
      timeCell(row.doneAt),
      timeCell(row.lesson.dueAt),
      ctx.k(row.statusKey),
      row.attemptNo === 1 && activity ? Math.round(activity.activeSeconds / 60) : "",
      row.attemptNo === 1 && activity ? activity.visitCount : "",
    ]);
  }

  finishSheet(sheet);
}
