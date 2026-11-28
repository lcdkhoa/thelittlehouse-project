import "server-only";
import ExcelJS from "exceljs";
import type { Translator } from "@/i18n";
import { addDiscussionSheet, addVideoSheet } from "./classroom-excel-research";
import { getClassMemberIds } from "./class-roster";
import { getCourseProgress } from "./course-progress";
import { DEFAULT_EXPORT_SHEETS, type ExportSheetId } from "./export-sheets";
import { buildGradebook } from "./gradebook";
import { prisma } from "./prisma";
import { addResearchExportSheets } from "./research-export";
import { getCodeMap } from "./student-code-service";
import {
  computeStudyTime,
  type StudyTimeActivity,
  type StudyTimeLesson,
  type StudyTimeProgress,
} from "./study-time";

/**
 * Teachers read every timestamp in Vietnam time. The production container runs
 * in UTC (no `TZ` in the Dockerfile), so `Date#getHours()` would be 7h behind.
 */
export const EXPORT_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Same default as `Quiz.passingScore @default(70)` in the schema. */
const DEFAULT_PASSING_SCORE = 70;

/**
 * Sanitize cell text against formula injection (CWE-1236, OWASP list:
 * `=`, `+`, `-`, `@`, tab, CR). An .xlsx string cell never evaluates as a
 * formula, but a teacher can re-save the sheet as CSV — the leading quote keeps
 * the value inert there too. The text itself is kept as-is (no trim).
 */
export function sanitizeExcelText(val: string | null | undefined): string {
  if (!val) return "";
  const text = String(val);
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

/**
 * Format duration in seconds to human-readable string (e.g. "12m 30s" or "45s").
 */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || isNaN(seconds)) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}s`;
  return `${m}m ${s}s`;
}

function vnParts(d: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: EXPORT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

function toDate(date: Date | string | null | undefined): Date | null {
  if (!date) return null;
  const d = typeof date === "string" ? new Date(date) : date;
  return isNaN(d.getTime()) ? null : d;
}

/** `DD/MM/YYYY HH:mm[:ss]` in Vietnam time, whatever the server time zone is. */
export function formatDateTime(
  date: Date | string | null | undefined,
  includeSeconds = false,
): string {
  const d = toDate(date);
  if (!d) return "—";
  const p = vnParts(d);
  const time = includeSeconds ? `${p.hour}:${p.minute}:${p.second}` : `${p.hour}:${p.minute}`;
  return `${p.day}/${p.month}/${p.year} ${time}`;
}

/** `YYYYMMDD` in Vietnam time — the date stamp of the export file name. */
export function formatDateStamp(date: Date): string {
  const p = vnParts(date);
  return `${p.year}${p.month}${p.day}`;
}

/** ASCII file-name part: strips Vietnamese diacritics, keeps `[a-z0-9-]`. */
export function slugifyFilePart(text: string | null | undefined, fallback: string): string {
  const slug = (text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || fallback;
}

export function applySheetStyling(sheet: ExcelJS.Worksheet) {
  const headerRow = sheet.getRow(1);
  headerRow.font = { name: "Arial", size: 11, bold: true, color: { argb: "FF0F172A" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF1F5F9" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "center" };
  headerRow.height = 26;

  sheet.columns.forEach((col) => {
    let maxLength = 0;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const valStr = cell.value != null ? String(cell.value) : "";
      if (valStr.length > maxLength) {
        maxLength = valStr.length;
      }
    });
    col.width = Math.min(Math.max(maxLength + 4, 12), 40);
  });
}

export type ClassroomWorkbookOptions = {
  /** Translator of the requesting teacher's locale (headers, statuses, sheet names). */
  t: Translator;
  /** Workbook author metadata — the brand serving the request. */
  creator: string;
  /** Sheets to write, in `EXPORT_SHEET_IDS` order. Defaults to `DEFAULT_EXPORT_SHEETS`. */
  sheets?: readonly ExportSheetId[];
  /** Gốc URL tuyệt đối của request, dùng cho liên kết tải tệp (spec 2026-11-24 §7.3). */
  origin?: string;
  /** Module kiểm tra tổng kết để tính thời gian riêng (D-473). */
  finalTestModuleId?: string | null;
};

/**
 * Build the class gradebook workbook. The default selection is the five sheets
 * teachers already had (spec 2026-11-24 §7):
 * 1. Gradebook matrix (students × graded items)
 * 2. Roster & course completion progress
 * 3. Detailed quiz attempts with durations and retry counts
 * + the video and discussion research sheets.
 */
export async function buildClassroomWorkbook(
  courseId: string,
  classId: string,
  { t, creator, sheets, origin, finalTestModuleId }: ClassroomWorkbookOptions,
): Promise<ExcelJS.Workbook> {
  const selected = sheets ?? DEFAULT_EXPORT_SHEETS;
  const memberIds = await getClassMemberIds(classId);
  const k = (key: string) => t(`teach.gradebook.excel.${key}`);

  const [gb, progress, users, memberships, enrollments, lessons, codeByUser] = await Promise.all([
    buildGradebook(courseId, { classId }),
    // Same roster as `{ classId }`, without a second `getClassMemberIds` round-trip.
    getCourseProgress(courseId, memberIds),
    memberIds.length > 0
      ? prisma.user.findMany({
          where: { id: { in: memberIds } },
          select: { id: true, name: true, email: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    memberIds.length > 0
      ? prisma.classMembership.findMany({
          where: { classId, userId: { in: memberIds } },
          select: { userId: true, joinedAt: true },
        })
      : Promise.resolve([]),
    memberIds.length > 0
      ? prisma.enrollment.findMany({
          where: { courseId, userId: { in: memberIds } },
          select: { userId: true, lastLessonId: true, completedAt: true },
        })
      : Promise.resolve([]),
    prisma.lesson.findMany({
      where: { module: { courseId } },
      select: {
        id: true,
        title: true,
        type: true,
        moduleId: true,
        optional: true,
        quiz: { select: { passingScore: true, required: true } },
      },
    }),
    getCodeMap(classId, memberIds),
  ]);

  const joinedAtByUser = new Map<string, Date>();
  for (const m of memberships) {
    joinedAtByUser.set(m.userId, m.joinedAt);
  }

  const enrollmentByUser = new Map<
    string,
    { lastLessonId: string | null; completedAt: Date | null }
  >();
  for (const e of enrollments) {
    enrollmentByUser.set(e.userId, { lastLessonId: e.lastLessonId, completedAt: e.completedAt });
  }

  const lessonTitleById = new Map<string, string>();
  const quizLessonMap = new Map<string, { id: string; title: string; passingScore: number }>();
  for (const l of lessons) {
    lessonTitleById.set(l.id, l.title);
    if (l.type === "QUIZ") {
      quizLessonMap.set(l.id, {
        id: l.id,
        title: l.title,
        passingScore: l.quiz?.passingScore ?? DEFAULT_PASSING_SCORE,
      });
    }
  }

  const quizLessonIds = [...quizLessonMap.keys()];
  const quizAttempts =
    memberIds.length > 0 && quizLessonIds.length > 0
      ? await prisma.quizAttempt.findMany({
          where: {
            userId: { in: memberIds },
            lessonId: { in: quizLessonIds },
            score: { not: null },
          },
          select: {
            id: true,
            userId: true,
            lessonId: true,
            score: true,
            passed: true,
            startedAt: true,
            createdAt: true,
            durationSeconds: true,
          },
          // `createdAt`, not `startedAt`: legacy single-shot attempts have a null
          // `startedAt`, which Postgres sorts LAST and would break "Lần n".
          // createdAt is the start time of an exam attempt and the submit time of
          // a legacy one — chronological for both kinds.
          orderBy: [{ userId: "asc" }, { lessonId: "asc" }, { createdAt: "asc" }],
        })
      : [];

  const [activities, progressRows] =
    selected.includes("progress") && memberIds.length > 0
      ? await Promise.all([
          prisma.lessonActivity.findMany({
            where: {
              userId: { in: memberIds },
              lessonId: { in: lessons.map((l) => l.id) },
            },
            select: {
              userId: true,
              lessonId: true,
              firstOpenedAt: true,
              activeSeconds: true,
            },
          }),
          prisma.lessonProgress.findMany({
            where: {
              userId: { in: memberIds },
              lessonId: { in: lessons.map((l) => l.id) },
            },
            select: {
              userId: true,
              lessonId: true,
              status: true,
              completedAt: true,
              createdAt: true,
            },
          }),
        ])
      : [[], []];

  const activitiesByUser = new Map<string, StudyTimeActivity[]>();
  for (const a of activities ?? []) {
    let list = activitiesByUser.get(a.userId);
    if (!list) {
      list = [];
      activitiesByUser.set(a.userId, list);
    }
    list.push({
      lessonId: a.lessonId,
      firstOpenedAt: a.firstOpenedAt,
      activeSeconds: a.activeSeconds,
    });
  }

  const progressByUser = new Map<string, StudyTimeProgress[]>();
  for (const p of progressRows ?? []) {
    let list = progressByUser.get(p.userId);
    if (!list) {
      list = [];
      progressByUser.set(p.userId, list);
    }
    list.push({
      lessonId: p.lessonId,
      status: p.status,
      completedAt: p.completedAt,
      createdAt: p.createdAt,
    });
  }

  const studyLessons: StudyTimeLesson[] = lessons.map((l) => ({
    id: l.id,
    moduleId: l.moduleId,
    required: !(l.optional || l.quiz?.required === false),
  }));

  const userById = new Map(users.map((u) => [u.id, u]));

  const wb = new ExcelJS.Workbook();
  wb.creator = creator;
  wb.created = new Date();

  // spec 2026-11-24 §7: sheets are written in `EXPORT_SHEET_IDS` order.
  // ── Sheet 1: Gradebook ───────────────────────────────────────────────────
  if (selected.includes("gradebook")) {
    const sheet1 = wb.addWorksheet(k("sheetGradebook"), {
      views: [{ state: "frozen", ySplit: 1, xSplit: 4 }],
    });

    const gbHeaders = [
      k("colIndex"),
      k("colStudentCode"),
      k("colName"),
      k("colEmail"),
      ...gb.items.map((i) => `${sanitizeExcelText(i.title)} (/${i.max})`),
      k("colAverage"),
    ];
    sheet1.addRow(gbHeaders);
    const avgCol = 4 + gb.items.length + 1;

    gb.students.forEach((s, idx) => {
      const pcts = gb.items
        .map((i) => {
          const c = s.cells[i.lessonId];
          return c?.score != null && i.max > 0 ? (c.score / i.max) * 100 : null;
        })
        .filter((v): v is number => v != null);

      // A number (not "85%") so the teacher can sort and compute on it.
      const avg = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null;
      const scores = gb.items.map((i) => {
        const cell = s.cells[i.lessonId];
        return cell?.score != null ? cell.score : "";
      });

      const row = sheet1.addRow([
        idx + 1,
        sanitizeExcelText(codeByUser.get(s.user.id) ?? ""),
        sanitizeExcelText(s.user.name),
        sanitizeExcelText(s.user.email),
        ...scores,
        avg ?? "—",
      ]);

      row.getCell(1).alignment = { horizontal: "center" };
      for (let colIdx = 5; colIdx <= avgCol; colIdx++) {
        row.getCell(colIdx).alignment = { horizontal: "center" };
      }
      row.getCell(avgCol).font = { bold: true };
    });
    applySheetStyling(sheet1);
  }

  // ── Sheet 2: Roster & Progress ─────────────────────────────────────────────
  if (selected.includes("progress")) {
    const sheet2 = wb.addWorksheet(k("sheetProgress"), {
      views: [{ state: "frozen", ySplit: 1, xSplit: 4 }],
    });

    const col11Key = finalTestModuleId ? "colStudyMinutes" : "colStudyMinutesAll";
    sheet2.addRow([
      k("colIndex"),
      k("colStudentCode"),
      k("colName"),
      k("colEmail"),
      k("colJoinedAt"),
      k("colLastLesson"),
      k("colCompleted"),
      k("colTotalLessons"),
      k("colProgress"),
      k("colStatus"),
      k(col11Key),
      k("colStudyStartedAt"),
      k("colStudyFinishedAt"),
      k("colStudySpanHours"),
      k("colFinalTestMinutes"),
    ]);

    users.forEach((u, idx) => {
      const joined = joinedAtByUser.get(u.id);
      const enr = enrollmentByUser.get(u.id);
      const completed = progress.byUser.get(u.id)?.completed ?? 0;
      const total = progress.totalLessons;
      const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
      const lastLessonTitle = enr?.lastLessonId
        ? lessonTitleById.get(enr.lastLessonId) || "—"
        : "—";
      const isCompleted = (completed === total && total > 0) || Boolean(enr?.completedAt);
      const statusText = isCompleted
        ? k("statusCompleted")
        : completed === 0
          ? k("statusNotStarted")
          : k("statusInProgress");

      const studyTime = computeStudyTime({
        lessons: studyLessons,
        finalTestModuleId: finalTestModuleId ?? null,
        activities: activitiesByUser.get(u.id) ?? [],
        progress: progressByUser.get(u.id) ?? [],
      });

      const row = sheet2.addRow([
        idx + 1,
        sanitizeExcelText(codeByUser.get(u.id) ?? ""),
        sanitizeExcelText(u.name),
        sanitizeExcelText(u.email),
        formatDateTime(joined),
        sanitizeExcelText(lastLessonTitle),
        completed,
        total,
        percent,
        statusText,
        studyTime.studyMinutes != null ? studyTime.studyMinutes : "",
        studyTime.studyStartedAt ? formatDateTime(studyTime.studyStartedAt) : "",
        studyTime.studyFinishedAt ? formatDateTime(studyTime.studyFinishedAt) : "",
        studyTime.studySpanHours != null ? studyTime.studySpanHours : "",
        studyTime.finalTestMinutes != null ? studyTime.finalTestMinutes : "",
      ]);

      for (const c of [1, 5, 7, 8, 9, 10, 11, 14, 15]) {
        row.getCell(c).alignment = { horizontal: "center" };
      }
    });
    applySheetStyling(sheet2);
  }

  // ── Sheet 3: Quiz Attempts ─────────────────────────────────────────────────
  if (selected.includes("attempts")) {
    const sheet3 = wb.addWorksheet(k("sheetAttempts"), {
      views: [{ state: "frozen", ySplit: 1, xSplit: 4 }],
    });

    sheet3.addRow([
      k("colIndex"),
      k("colStudentCode"),
      k("colName"),
      k("colEmail"),
      k("colQuiz"),
      k("colAttempt"),
      k("colStartedAt"),
      k("colSubmittedAt"),
      k("colDuration"),
      k("colScore"),
      k("colResult"),
    ]);

    const attemptCounter = new Map<string, number>();
    let attemptRowIdx = 1;

    for (const att of quizAttempts) {
      const u = userById.get(att.userId);
      const q = quizLessonMap.get(att.lessonId);
      if (!u || !q) continue;

      const groupKey = `${att.userId}:${att.lessonId}`;
      const count = (attemptCounter.get(groupKey) ?? 0) + 1;
      attemptCounter.set(groupKey, count);

      const isPassed =
        att.passed != null ? att.passed : att.score != null ? att.score >= q.passingScore : false;
      // Exam attempts are created at START, so createdAt is not the submit time.
      const submittedAt =
        att.startedAt && att.durationSeconds != null
          ? new Date(att.startedAt.getTime() + att.durationSeconds * 1000)
          : att.createdAt;

      const row = sheet3.addRow([
        attemptRowIdx++,
        sanitizeExcelText(codeByUser.get(att.userId) ?? ""),
        sanitizeExcelText(u.name),
        sanitizeExcelText(u.email),
        sanitizeExcelText(q.title),
        t("teach.gradebook.excel.attemptN", { n: count }),
        formatDateTime(att.startedAt, true),
        formatDateTime(submittedAt, true),
        formatDuration(att.durationSeconds),
        att.score ?? "—",
        isPassed ? k("resultPassed") : k("resultFailed"),
      ]);

      for (const c of [1, 6, 7, 8, 9, 10, 11]) {
        row.getCell(c).alignment = { horizontal: "center" };
      }
    }
    applySheetStyling(sheet3);
  }

  // ── Sheet 4: Xem video (mẫu luận văn, spec 2026-11-23 §8) ───────────────
  if (selected.includes("video")) {
    await addVideoSheet(wb, { courseId, classId, memberIds, users, codeByUser, k });
  }

  // ── Sheet 5: Thảo luận có ô (mẫu luận văn, spec 2026-11-23 §8) ──────────
  if (selected.includes("discussion")) {
    await addDiscussionSheet(wb, { courseId, classId, memberIds, users, codeByUser, k });
  }

  // ── Sheet 6+: research sheets (spec 2026-11-24 §7) ─────────────────────
  await addResearchExportSheets(
    wb,
    { courseId, classId, memberIds, users, codeByUser, k, origin },
    selected,
  );

  return wb;
}
