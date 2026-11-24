import "server-only";
import type ExcelJS from "exceljs";
import { sortResearchUsers } from "./classroom-excel-research";
import { prisma } from "./prisma";
import {
  buildQuestionResults,
  type QuestionResult,
  type SnapshotQuestion,
} from "./quiz-question-results";
import {
  addResearchSheet,
  commonCells,
  finishSheet,
  textCell,
  timeCell,
} from "./research-export-common";
import type { ResearchExportContext } from "./research-export-context";

/** One graded quiz attempt as the two quiz sheets read it (spec 2026-11-24 §7.3). */
export type QuizAttemptRow = {
  id: string;
  userId: string;
  lessonId: string;
  score: number | null;
  passed: boolean | null;
  answers: unknown;
  servedQuestions: unknown;
  questionResults: unknown;
  retakeReflection: string | null;
  startedAt: Date | null;
  durationSeconds: number | null;
  createdAt: Date;
};

export type QuizExportData = {
  attempts: QuizAttemptRow[];
  questionsByLesson: Map<string, SnapshotQuestion[]>;
};

/** The `answers` map Prisma stores: question (or GROUP child) id ⇒ chosen ids. */
type AnswersMap = Record<string, string[]>;

/** A stored `answers` Json value ⇒ flat map, or `null` when it is not one. */
function answersMap(value: unknown): AnswersMap | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const out: AnswersMap = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!Array.isArray(entry)) return null;
    if (!entry.every((item) => typeof item === "string")) return null;
    out[key] = entry as string[];
  }
  return out;
}

/** The questions actually drawn for an attempt (`servedQuestions`), when recorded. */
function servedQuestionIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) return null;
    const questionId = (entry as Record<string, unknown>).questionId;
    if (typeof questionId !== "string") return null;
    ids.push(questionId);
  }
  return ids;
}

function isQuestionResult(value: unknown): value is QuestionResult {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.questionId === "string" &&
    typeof row.order === "string" &&
    typeof row.type === "string" &&
    typeof row.chosen === "string" &&
    typeof row.correct === "string" &&
    typeof row.isCorrect === "boolean"
  );
}

/** The per-question snapshot frozen at submit time, when the attempt has one. */
function snapshotResults(value: unknown): QuestionResult[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  if (!value.every(isQuestionResult)) return null;
  return value as QuestionResult[];
}

/** Editor order — `sortOrder` asc, ties by id — the order `buildQuestionResults` uses. */
function sortEditorOrder(questions: SnapshotQuestion[]): SnapshotQuestion[] {
  return [...questions].sort((a, b) => {
    const delta = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (delta !== 0) return delta;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** Positional matching is only safe for text answers, independent of option ids. */
function allFillBlank(questions: SnapshotQuestion[]): boolean {
  return questions.every((question) => question.type === "FILL_BLANK");
}

/** GROUP children live under the composite key `"<questionId>::<childId>"`. */
function questionIdOf(key: string): string {
  const index = key.indexOf("::");
  return index === -1 ? key : key.slice(0, index);
}

/**
 * Results of one graded attempt (spec 2026-11-24 §7.3). Prefer the frozen
 * snapshot; otherwise re-grade by question id. Only a FILL_BLANK-only quiz may
 * fall back to mapping the i-th stored answer to the i-th question (ids change
 * on every save; choice answers would point at options that no longer exist).
 */
export function resultsForAttempt(
  attempt: { answers: unknown; questionResults: unknown; servedQuestions?: unknown },
  current: SnapshotQuestion[],
): { results: QuestionResult[]; estimated: boolean } | null {
  const snapshot = snapshotResults(attempt.questionResults);
  if (snapshot) return { results: snapshot, estimated: false };

  const answers = answersMap(attempt.answers);
  if (!answers) return null;
  const keys = Object.keys(answers);
  if (keys.length === 0) return null;

  let ordered = sortEditorOrder(current);
  let positionalCount = ordered.length;
  let idsDoNotMatch = false;

  // A pooled attempt records only the questions actually served. Re-grade those
  // alone; a missing id means the bank changed, so ids no longer match.
  const servedIds = servedQuestionIds(attempt.servedQuestions);
  if (servedIds) {
    const currentIds = new Set(current.map((question) => question.id));
    if (servedIds.every((id) => currentIds.has(id))) {
      const served = new Set(servedIds);
      ordered = ordered.filter((question) => served.has(question.id));
      positionalCount = ordered.length;
    } else {
      idsDoNotMatch = true;
      positionalCount = servedIds.length;
    }
  }

  const ids = new Set(ordered.map((question) => question.id));
  const byId = !idsDoNotMatch && keys.every((key) => ids.has(questionIdOf(key)));
  if (byId) return { results: buildQuestionResults(ordered, answers), estimated: false };

  // Bản lưu mới của quiz tạo lại câu hỏi với id MỚI. Chỉ câu FILL_BLANK mới an toàn
  // để ghép theo vị trí (đáp án là chữ em gõ, không phải id phương án).
  if (!allFillBlank(ordered)) return null;
  if (keys.length !== positionalCount) return null;

  const mappedQuestions = ordered.slice(0, positionalCount);
  const rekeyed: AnswersMap = {};
  mappedQuestions.forEach((question, index) => {
    const key = keys[index];
    if (key === undefined) return;
    rekeyed[question.id] = answers[key] ?? [];
  });
  return { results: buildQuestionResults(mappedQuestions, rekeyed), estimated: true };
}

/** Attempts of one student × lesson, oldest first. */
function attemptsFor(data: QuizExportData, userId: string, lessonId: string): QuizAttemptRow[] {
  return data.attempts
    .filter((attempt) => attempt.userId === userId && attempt.lessonId === lessonId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

/** A plain number, or `"<n> (ước tính)"` when the answers were mapped positionally. */
function countCell(value: number, estimated: boolean, suffix: string): number | string {
  return estimated ? `${value} ${suffix}` : value;
}

/** Exam attempts carry `startedAt`; a normal attempt is only known by submit time. */
function startedCell(ctx: ResearchExportContext, attempt: QuizAttemptRow): string {
  if (attempt.startedAt) return timeCell(attempt.startedAt);
  if (attempt.durationSeconds == null) return "";
  const startedAt = new Date(attempt.createdAt.getTime() - attempt.durationSeconds * 1000);
  return `${timeCell(startedAt)} ${ctx.k("estimatedSuffix")}`;
}

function submittedCell(attempt: QuizAttemptRow): string {
  if (attempt.startedAt && attempt.durationSeconds != null) {
    return timeCell(new Date(attempt.startedAt.getTime() + attempt.durationSeconds * 1000));
  }
  return timeCell(attempt.createdAt);
}

/** Question rows the loader maps into `SnapshotQuestion` (options in authored order). */
type QuestionRow = {
  id: string;
  type: string;
  points: number | null;
  sortOrder: number;
  prompt: string | null;
  data: unknown;
  quiz: { lessonId: string };
  options: { id: string; text: string; isCorrect: boolean; sortOrder: number }[];
};

function toSnapshotQuestion(row: QuestionRow): SnapshotQuestion {
  return {
    id: row.id,
    type: row.type,
    points: row.points ?? undefined,
    data: row.data ?? undefined,
    sortOrder: row.sortOrder,
    prompt: row.prompt ?? undefined,
    options: row.options.map((option) => ({
      id: option.id,
      text: option.text,
      isCorrect: option.isCorrect,
      sortOrder: option.sortOrder,
    })),
  } as unknown as SnapshotQuestion;
}

/**
 * Everything the two quiz sheets need: the graded attempts of the class members
 * on the QUIZ lessons, and the CURRENT questions of those lessons (options in
 * authored order, never the served shuffle).
 */
export async function loadQuizExportData(ctx: ResearchExportContext): Promise<QuizExportData> {
  const questionsByLesson = new Map<string, SnapshotQuestion[]>();
  const lessonIds = ctx.lessons
    .filter((lesson) => lesson.type === "QUIZ")
    .map((lesson) => lesson.id);
  if (lessonIds.length === 0 || ctx.memberIds.length === 0) {
    return { attempts: [], questionsByLesson };
  }

  const [attempts, questions] = await Promise.all([
    prisma.quizAttempt.findMany({
      where: {
        lessonId: { in: lessonIds },
        userId: { in: ctx.memberIds },
        score: { not: null },
      },
      select: {
        id: true,
        userId: true,
        lessonId: true,
        score: true,
        passed: true,
        answers: true,
        servedQuestions: true,
        questionResults: true,
        retakeReflection: true,
        startedAt: true,
        durationSeconds: true,
        createdAt: true,
      },
      orderBy: [{ userId: "asc" }, { lessonId: "asc" }, { createdAt: "asc" }],
    }),
    prisma.question.findMany({
      where: { quiz: { lessonId: { in: lessonIds } } },
      select: {
        id: true,
        type: true,
        points: true,
        sortOrder: true,
        prompt: true,
        data: true,
        quiz: { select: { lessonId: true } },
        options: {
          select: { id: true, text: true, isCorrect: true, sortOrder: true },
          orderBy: { sortOrder: "asc" },
        },
      },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  for (const question of questions) {
    const mapped = toSnapshotQuestion(question);
    const list = questionsByLesson.get(question.quiz.lessonId);
    if (list) list.push(mapped);
    else questionsByLesson.set(question.quiz.lessonId, [mapped]);
  }

  return { attempts, questionsByLesson };
}

/** "Kiểm tra từng lần": one row per graded attempt (spec 2026-11-24 §7.3). */
export function addQuizAttemptsSheet(
  wb: ExcelJS.Workbook,
  ctx: ResearchExportContext,
  data: QuizExportData,
): void {
  const sheet = addResearchSheet(wb, ctx.k("sheetQuizAttempts"), [
    ctx.k("colStudentCode"),
    ctx.k("colHoTen"),
    ctx.k("colClass"),
    ctx.k("colAccountType"),
    ctx.k("colUnit"),
    ctx.k("colQuizCode"),
    ctx.k("colAttemptN"),
    ctx.k("quizColStartedAt"),
    ctx.k("quizColSubmittedAt"),
    ctx.k("colCorrectCount"),
    ctx.k("colTotalQuestions"),
    ctx.k("colRetakeReflection"),
    ctx.k("colScorePct"),
  ]);

  const suffix = ctx.k("estimatedSuffix");
  const students = sortResearchUsers(ctx);

  for (const student of students) {
    for (const lesson of ctx.lessons) {
      if (lesson.type !== "QUIZ") continue;
      const current = data.questionsByLesson.get(lesson.id) ?? [];
      const attempts = attemptsFor(data, student.id, lesson.id);
      attempts.forEach((attempt, index) => {
        const outcome = resultsForAttempt(attempt, current);
        const results = outcome ? outcome.results : null;
        const correct = results ? results.filter((entry) => entry.isCorrect).length : null;
        const total = results ? results.length : null;
        const estimated = outcome?.estimated ?? false;

        sheet.addRow([
          ...commonCells(ctx, student.id, lesson.unit),
          textCell(lesson.code),
          index + 1,
          startedCell(ctx, attempt),
          submittedCell(attempt),
          correct === null ? "" : countCell(correct, estimated, suffix),
          total === null ? "" : countCell(total, estimated, suffix),
          textCell(attempt.retakeReflection),
          attempt.score ?? "",
        ]);
      });
    }
  }

  finishSheet(sheet);
}

/** "Từng câu": one row per attempt × question result (spec 2026-11-24 §7.3). */
export function addQuizQuestionsSheet(
  wb: ExcelJS.Workbook,
  ctx: ResearchExportContext,
  data: QuizExportData,
): void {
  const sheet = addResearchSheet(wb, ctx.k("sheetQuizQuestions"), [
    ctx.k("colStudentCode"),
    ctx.k("colHoTen"),
    ctx.k("colClass"),
    ctx.k("colAccountType"),
    ctx.k("colUnit"),
    ctx.k("colQuizCode"),
    ctx.k("colAttemptN"),
    ctx.k("colQuestionNo"),
    ctx.k("colChosen"),
    ctx.k("colCorrectAnswer"),
    ctx.k("colIsCorrect"),
  ]);

  const suffix = ctx.k("estimatedSuffix");
  const students = sortResearchUsers(ctx);

  for (const student of students) {
    for (const lesson of ctx.lessons) {
      if (lesson.type !== "QUIZ") continue;
      const current = data.questionsByLesson.get(lesson.id) ?? [];
      const attempts = attemptsFor(data, student.id, lesson.id);
      attempts.forEach((attempt, index) => {
        const outcome = resultsForAttempt(attempt, current);
        if (!outcome) return;
        for (const result of outcome.results) {
          const mark = result.isCorrect ? 1 : 0;
          sheet.addRow([
            ...commonCells(ctx, student.id, lesson.unit),
            textCell(lesson.code),
            index + 1,
            textCell(result.order),
            textCell(result.chosen),
            textCell(result.correct),
            outcome.estimated ? `${mark} ${suffix}` : mark,
          ]);
        }
      });
    }
  }

  finishSheet(sheet);
}
