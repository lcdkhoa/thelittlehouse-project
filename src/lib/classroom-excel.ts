import "server-only";
import ExcelJS from "exceljs";
import { getClassMemberIds } from "./class-roster";
import { getCourseProgress } from "./course-progress";
import { buildGradebook } from "./gradebook";
import { prisma } from "./prisma";

/**
 * Sanitize cell values against formula injection (CWE-1236).
 * Prepends a single quote if the text begins with dangerous formula triggers.
 */
export function sanitizeExcelText(val: string | null | undefined): string {
  if (!val) return "";
  const trimmed = String(val).trim();
  if (/^[=+\-@]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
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

/**
 * Format date timestamp to standard Vietnamese locale format (DD/MM/YYYY HH:mm).
 */
export function formatDateTime(
  date: Date | string | null | undefined,
  includeSeconds = false,
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (isNaN(d.getTime())) return "—";

  const pad = (n: number) => String(n).padStart(2, "0");
  const day = pad(d.getDate());
  const month = pad(d.getMonth() + 1);
  const year = d.getFullYear();
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());

  if (includeSeconds) {
    const seconds = pad(d.getSeconds());
    return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
  }
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

function applySheetStyling(sheet: ExcelJS.Worksheet) {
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
      const valStr = cell.value ? String(cell.value) : "";
      if (valStr.length > maxLength) {
        maxLength = valStr.length;
      }
    });
    col.width = Math.min(Math.max(maxLength + 4, 12), 40);
  });
}

/**
 * Build a 3-sheet Excel workbook for a managed class:
 * 1. "Bang-diem": Gradebook matrix (students × graded items)
 * 2. "Tien-do-hoc-tap": Roster & course completion progress
 * 3. "Lich-su-kiem-tra": Detailed quiz attempts with durations and retry counts
 */
export async function buildClassroomWorkbook(
  courseId: string,
  classId: string,
): Promise<ExcelJS.Workbook> {
  const memberIds = await getClassMemberIds(classId);

  const [gb, progress, users, memberships, enrollments, lessons] = await Promise.all([
    buildGradebook(courseId, { classId }),
    getCourseProgress(courseId, { classId }),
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
        quiz: { select: { passingScore: true } },
      },
    }),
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
        passingScore: l.quiz?.passingScore ?? 80,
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
          orderBy: [{ userId: "asc" }, { lessonId: "asc" }, { startedAt: "asc" }],
        })
      : [];

  const userById = new Map(users.map((u) => [u.id, u]));

  const wb = new ExcelJS.Workbook();
  wb.creator = "Littlehouse LMS";
  wb.created = new Date();

  // ── Sheet 1: Bang-diem (Gradebook) ───────────────────────────────────────
  const sheet1 = wb.addWorksheet("Bang-diem", {
    views: [{ state: "frozen", ySplit: 1, xSplit: 3 }],
  });

  const gbHeaders = [
    "STT",
    "Họ và tên",
    "Email",
    ...gb.items.map((i) => `${i.title} (/${i.max})`),
    "Điểm trung bình (%)",
  ];
  sheet1.addRow(gbHeaders);

  gb.students.forEach((s, idx) => {
    const pcts = gb.items
      .map((i) => {
        const c = s.cells[i.lessonId];
        return c?.score != null && i.max > 0 ? (c.score / i.max) * 100 : null;
      })
      .filter((v): v is number => v != null);

    const avg = pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null;
    const scores = gb.items.map((i) => {
      const cell = s.cells[i.lessonId];
      return cell?.score != null ? cell.score : "";
    });

    const row = sheet1.addRow([
      idx + 1,
      sanitizeExcelText(s.user.name),
      sanitizeExcelText(s.user.email),
      ...scores,
      avg != null ? `${avg}%` : "—",
    ]);

    row.getCell(1).alignment = { horizontal: "center" };
    for (let colIdx = 4; colIdx <= 3 + gb.items.length + 1; colIdx++) {
      row.getCell(colIdx).alignment = { horizontal: "center" };
    }
  });
  applySheetStyling(sheet1);

  // ── Sheet 2: Tien-do-hoc-tap (Roster & Progress) ───────────────────────────
  const sheet2 = wb.addWorksheet("Tien-do-hoc-tap", {
    views: [{ state: "frozen", ySplit: 1, xSplit: 3 }],
  });

  const progressHeaders = [
    "STT",
    "Họ và tên",
    "Email",
    "Ngày tham gia lớp",
    "Bài học gần nhất",
    "Số bài hoàn thành",
    "Tổng số bài",
    "Tiến độ (%)",
    "Trạng thái hoàn thành",
  ];
  sheet2.addRow(progressHeaders);

  users.forEach((u, idx) => {
    const joined = joinedAtByUser.get(u.id);
    const enr = enrollmentByUser.get(u.id);
    const completed = progress.byUser.get(u.id)?.completed ?? 0;
    const total = progress.totalLessons;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    const lastLessonTitle = enr?.lastLessonId ? lessonTitleById.get(enr.lastLessonId) || "—" : "—";
    const isCompleted = (completed === total && total > 0) || Boolean(enr?.completedAt);
    const statusText = isCompleted
      ? "Đã hoàn thành"
      : completed === 0
        ? "Chưa bắt đầu"
        : "Đang học";

    const row = sheet2.addRow([
      idx + 1,
      sanitizeExcelText(u.name),
      sanitizeExcelText(u.email),
      formatDateTime(joined),
      sanitizeExcelText(lastLessonTitle),
      completed,
      total,
      percent,
      statusText,
    ]);

    row.getCell(1).alignment = { horizontal: "center" };
    row.getCell(4).alignment = { horizontal: "center" };
    row.getCell(6).alignment = { horizontal: "center" };
    row.getCell(7).alignment = { horizontal: "center" };
    row.getCell(8).alignment = { horizontal: "center" };
    row.getCell(9).alignment = { horizontal: "center" };
  });
  applySheetStyling(sheet2);

  // ── Sheet 3: Lich-su-kiem-tra (Quiz Attempts) ─────────────────────────────
  const sheet3 = wb.addWorksheet("Lich-su-kiem-tra", {
    views: [{ state: "frozen", ySplit: 1, xSplit: 3 }],
  });

  const attemptHeaders = [
    "STT",
    "Họ và tên",
    "Email",
    "Bài kiểm tra",
    "Lần thi",
    "Bắt đầu lúc",
    "Nộp bài lúc",
    "Thời lượng",
    "Điểm số (%)",
    "Kết quả",
  ];
  sheet3.addRow(attemptHeaders);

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
    const submittedAt =
      att.startedAt && att.durationSeconds != null
        ? new Date(att.startedAt.getTime() + att.durationSeconds * 1000)
        : att.createdAt;

    const row = sheet3.addRow([
      attemptRowIdx++,
      sanitizeExcelText(u.name),
      sanitizeExcelText(u.email),
      sanitizeExcelText(q.title),
      `Lần ${count}`,
      formatDateTime(att.startedAt, true),
      formatDateTime(submittedAt, true),
      formatDuration(att.durationSeconds),
      att.score ?? "—",
      isPassed ? "Đạt" : "Chưa đạt",
    ]);

    row.getCell(1).alignment = { horizontal: "center" };
    row.getCell(5).alignment = { horizontal: "center" };
    row.getCell(6).alignment = { horizontal: "center" };
    row.getCell(7).alignment = { horizontal: "center" };
    row.getCell(8).alignment = { horizontal: "center" };
    row.getCell(9).alignment = { horizontal: "center" };
    row.getCell(10).alignment = { horizontal: "center" };
  }
  applySheetStyling(sheet3);

  return wb;
}
