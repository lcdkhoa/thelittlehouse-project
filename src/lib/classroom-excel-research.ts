import "server-only";
import type ExcelJS from "exceljs";
import { applySheetStyling, formatDateTime, sanitizeExcelText } from "./classroom-excel";
import { prisma } from "./prisma";
import {
  parseDiscussionFields,
  parseFieldValues,
  type DiscussionField,
  type DiscussionFieldValues,
} from "./discussion-fields";
import { effectiveThreshold } from "./lesson-completion";
import { checkpointColumn, watchedPct } from "./video-watch";

export type ResearchSheetContext = {
  courseId: string;
  classId: string;
  memberIds: string[];
  users: { id: string; name: string | null }[];
  codeByUser: Map<string, string>;
  k: (key: string) => string;
  /** Gốc URL tuyệt đối để dựng liên kết tải tệp (spec 2026-11-24 §7.3). */
  origin?: string;
};

type VideoWatchRow = {
  userId: string;
  lessonId: string;
  durationSec: number;
  maxWatchedSec: number;
  fullWatchedAt: Date | null;
  createdAt: Date;
  rewatchCount: number;
};

type CheckpointAnswerRow = {
  userId: string;
  lessonId: string;
  ordinal: number;
  correct: boolean;
};

type LessonProgressRow = {
  userId: string;
  lessonId: string;
  status: string;
  completedAt: Date | null;
};

const VI_COLLATOR = new Intl.Collator("vi", { numeric: true });

/**
 * Số "Bài" cho cột E. Ưu tiên: module ghi rõ "Bài N" → khoá ghi "Bài N" (mỗi bài một khoá)
 * → module bắt đầu bằng số ("7. …") → thứ tự module (1-based).
 */
export function unitNumber(moduleTitle: string, courseTitle: string, moduleIndex: number): number {
  const moduleText = (moduleTitle ?? "").normalize("NFC").toLocaleLowerCase("vi");
  const explicitModule = /^\s*bài\s*(\d+)/.exec(moduleText);
  if (explicitModule?.[1]) return Number.parseInt(explicitModule[1], 10);

  const courseText = (courseTitle ?? "").normalize("NFC").toLocaleLowerCase("vi");
  const explicitCourse = /^\s*bài\s*(\d+)/.exec(courseText);
  if (explicitCourse?.[1]) return Number.parseInt(explicitCourse[1], 10);

  const leadingNumber = /^\s*(\d+)/.exec(moduleTitle ?? "");
  if (leadingNumber?.[1]) return Number.parseInt(leadingNumber[1], 10);

  return moduleIndex;
}

type ResearchLessonOrder = {
  sortOrder: number;
  module: { sortOrder: number };
  section: { sortOrder: number } | null;
};

/** Both research sheets order lessons module → section (`null` first) → sortOrder. */
export function sortResearchLessons<T extends ResearchLessonOrder>(lessons: T[]): T[] {
  return [...lessons].sort((a, b) => {
    const byModule = a.module.sortOrder - b.module.sortOrder;
    if (byModule !== 0) return byModule;
    const bySection = (a.section?.sortOrder ?? -1) - (b.section?.sortOrder ?? -1);
    if (bySection !== 0) return bySection;
    return a.sortOrder - b.sortOrder;
  });
}

/** Coded students first (numeric-aware by code), then the rest by name. */
export function sortResearchUsers(
  ctx: ResearchSheetContext,
): { id: string; name: string | null }[] {
  const memberIdSet = new Set(ctx.memberIds);
  const codeEntries = ctx.users
    .filter((user) => memberIdSet.has(user.id))
    .map((user) => ({ user, code: ctx.codeByUser.get(user.id) ?? "" }));

  return [
    ...codeEntries
      .filter((entry) => entry.code.length > 0)
      .sort((a, b) => VI_COLLATOR.compare(a.code, b.code))
      .map((entry) => entry.user),
    ...codeEntries
      .filter((entry) => entry.code.length === 0)
      .sort((a, b) => VI_COLLATOR.compare(a.user.name ?? "", b.user.name ?? ""))
      .map((entry) => entry.user),
  ];
}

export async function addVideoSheet(
  wb: ExcelJS.Workbook,
  ctx: ResearchSheetContext,
): Promise<void> {
  const [cls, course, modules, lessons] = await Promise.all([
    prisma.class.findUnique({ where: { id: ctx.classId }, select: { title: true } }),
    prisma.course.findUnique({ where: { id: ctx.courseId }, select: { title: true } }),
    prisma.module.findMany({
      where: { courseId: ctx.courseId },
      select: { id: true, sortOrder: true },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.lesson.findMany({
      where: { module: { courseId: ctx.courseId }, type: "VIDEO" },
      select: {
        id: true,
        title: true,
        sortOrder: true,
        moduleId: true,
        completionRule: true,
        completionThreshold: true,
        module: { select: { title: true, sortOrder: true } },
        section: { select: { sortOrder: true } },
        quiz: {
          select: {
            questions: {
              where: { atSeconds: { not: null } },
              select: { id: true },
            },
          },
        },
      },
    }),
  ]);

  const moduleIndexById = new Map<string, number>();
  modules.forEach((module, index) => moduleIndexById.set(module.id, index + 1));
  const lessonIds = lessons.map((lesson) => lesson.id);

  let watches: VideoWatchRow[] = [];
  let answers: CheckpointAnswerRow[] = [];
  let progress: LessonProgressRow[] = [];
  const trackingStartByLesson = new Map<string, Date>();
  const hasMembers = ctx.memberIds.length > 0;
  if (lessonIds.length > 0) {
    const [watchRows, answerRows, progressRows, trackingStarts] = await Promise.all([
      hasMembers
        ? prisma.videoWatch.findMany({
            where: {
              userId: { in: ctx.memberIds },
              lessonId: { in: lessonIds },
            },
            select: {
              userId: true,
              lessonId: true,
              durationSec: true,
              maxWatchedSec: true,
              fullWatchedAt: true,
              createdAt: true,
              rewatchCount: true,
            },
          })
        : Promise.resolve([] as VideoWatchRow[]),
      hasMembers
        ? prisma.checkpointFirstAnswer.findMany({
            where: {
              userId: { in: ctx.memberIds },
              lessonId: { in: lessonIds },
            },
            select: { userId: true, lessonId: true, ordinal: true, correct: true },
          })
        : Promise.resolve([] as CheckpointAnswerRow[]),
      hasMembers
        ? prisma.lessonProgress.findMany({
            where: {
              userId: { in: ctx.memberIds },
              lessonId: { in: lessonIds },
            },
            select: { userId: true, lessonId: true, status: true, completedAt: true },
          })
        : Promise.resolve([] as LessonProgressRow[]),
      prisma.videoWatch.groupBy({
        by: ["lessonId"],
        where: { lessonId: { in: lessonIds } },
        _min: { createdAt: true },
      }),
    ]);
    watches = watchRows;
    answers = answerRows;
    progress = progressRows;
    for (const row of trackingStarts) {
      const createdAt = row._min.createdAt;
      if (createdAt) trackingStartByLesson.set(row.lessonId, createdAt);
    }
  }

  const watchByKey = new Map<string, VideoWatchRow>();
  for (const watch of watches) watchByKey.set(`${watch.userId}:${watch.lessonId}`, watch);

  const answersByKey = new Map<string, { ordinal: number; correct: boolean }[]>();
  for (const answer of answers) {
    const key = `${answer.userId}:${answer.lessonId}`;
    const list = answersByKey.get(key) ?? [];
    list.push({ ordinal: answer.ordinal, correct: answer.correct });
    answersByKey.set(key, list);
  }

  const progressByKey = new Map<string, LessonProgressRow>();
  for (const row of progress) progressByKey.set(`${row.userId}:${row.lessonId}`, row);

  const sortedLessons = sortResearchLessons(lessons);

  const segmentById = new Map<string, number>();
  const segmentCountByModule = new Map<string, number>();
  for (const lesson of sortedLessons) {
    const segment = (segmentCountByModule.get(lesson.moduleId) ?? 0) + 1;
    segmentCountByModule.set(lesson.moduleId, segment);
    segmentById.set(lesson.id, segment);
  }

  const sortedUsers = sortResearchUsers(ctx);

  const sheet = wb.addWorksheet(ctx.k("sheetVideo"), {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.addRow([
    ctx.k("colStudentCode"),
    ctx.k("colHoTen"),
    ctx.k("colClass"),
    ctx.k("colAccountType"),
    ctx.k("colUnit"),
    ctx.k("colVideoSegment"),
    ctx.k("colWatchedAll"),
    ctx.k("colWatchedPct"),
    ctx.k("colWatchedAt"),
    ctx.k("colRewatch"),
    ctx.k("colCheckpointFirst"),
    ctx.k("colLessonTitle"),
  ]);

  const classTitle = cls?.title ?? "";
  const courseTitle = course?.title ?? "";
  for (const user of sortedUsers) {
    const code = ctx.codeByUser.get(user.id) ?? "";
    for (const lesson of sortedLessons) {
      const key = `${user.id}:${lesson.id}`;
      const watch = watchByKey.get(key);
      const lp = progressByKey.get(key);
      const done = lp?.status === "COMPLETED";
      const est = (value: string) => `${value} ${ctx.k("estimatedSuffix")}`;
      const totalCheckpoints = lesson.quiz?.questions.length ?? 0;
      const lessonAnswers = answersByKey.get(key) ?? [];
      // A VideoWatch row is measured data: the LessonProgress back-fill applies only
      // when the lesson was completed before measurement started.
      const measuredSince = trackingStartByLesson.get(lesson.id) ?? watch?.createdAt ?? null;
      const backfillAt =
        done && lp?.completedAt && (measuredSince === null || lp.completedAt < measuredSince)
          ? lp.completedAt
          : null;
      const watchedAll = watch?.fullWatchedAt
        ? ctx.k("valueYes")
        : backfillAt
          ? est(ctx.k("valueYes"))
          : ctx.k("valueNo");
      const watchedPctValue = watch
        ? watchedPct(watch.maxWatchedSec, watch.durationSec)
        : backfillAt && lesson.completionRule === "WATCH_END"
          ? est(`≥${effectiveThreshold("WATCH_END", lesson.completionThreshold)}`)
          : lp
            ? ""
            : 0;
      const watchedAt = watch?.fullWatchedAt
        ? formatDateTime(watch.fullWatchedAt)
        : backfillAt
          ? est(formatDateTime(backfillAt))
          : "";
      const rewatch = watch ? watch.rewatchCount : lp ? "" : 0;
      sheet.addRow([
        sanitizeExcelText(code),
        sanitizeExcelText(user.name),
        sanitizeExcelText(classTitle),
        ctx.k("valueHS"),
        unitNumber(lesson.module.title, courseTitle, moduleIndexById.get(lesson.moduleId) ?? 0),
        segmentById.get(lesson.id) ?? 1,
        watchedAll,
        watchedPctValue,
        watchedAt,
        rewatch,
        checkpointColumn(totalCheckpoints, lessonAnswers) ?? "",
        sanitizeExcelText(lesson.title),
      ]);
    }
  }
  applySheetStyling(sheet);
}

/** One row per top-level discussion post: structured field values, or the free-text body. */
export async function addDiscussionSheet(
  wb: ExcelJS.Workbook,
  ctx: ResearchSheetContext,
): Promise<void> {
  const [cls, course, modules, lessons] = await Promise.all([
    prisma.class.findUnique({ where: { id: ctx.classId }, select: { title: true } }),
    prisma.course.findUnique({ where: { id: ctx.courseId }, select: { title: true } }),
    prisma.module.findMany({
      where: { courseId: ctx.courseId },
      select: { id: true, sortOrder: true },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.lesson.findMany({
      where: { module: { courseId: ctx.courseId }, type: "DISCUSSION" },
      select: {
        id: true,
        title: true,
        sortOrder: true,
        moduleId: true,
        module: { select: { title: true, sortOrder: true } },
        section: { select: { sortOrder: true } },
        discussionFields: true,
      },
    }),
  ]);

  const moduleIndexById = new Map<string, number>();
  modules.forEach((module, index) => moduleIndexById.set(module.id, index + 1));

  const fieldsByLesson = new Map<string, DiscussionField[]>();
  for (const lesson of lessons) {
    const fields = parseDiscussionFields(lesson.discussionFields);
    if (fields.length > 0) fieldsByLesson.set(lesson.id, fields);
  }

  const sortedLessons = sortResearchLessons(lessons);
  const structuredLessons = sortedLessons.filter((lesson) => fieldsByLesson.has(lesson.id));

  const labels: string[] = [];
  const seenLabels = new Set<string>();
  for (const lesson of structuredLessons) {
    for (const field of fieldsByLesson.get(lesson.id) ?? []) {
      if (seenLabels.has(field.label)) continue;
      seenLabels.add(field.label);
      labels.push(field.label);
    }
  }

  const lessonById = new Map(sortedLessons.map((lesson) => [lesson.id, lesson]));
  const lessonIds = sortedLessons.map((lesson) => lesson.id);

  const messages =
    ctx.memberIds.length > 0 && lessonIds.length > 0
      ? await prisma.discussionMessage.findMany({
          where: {
            lessonId: { in: lessonIds },
            parentId: null,
            userId: { in: ctx.memberIds },
          },
          select: { userId: true, lessonId: true, fields: true, body: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        })
      : [];

  const sheet = wb.addWorksheet(ctx.k("sheetDiscussion"), {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.addRow([
    ctx.k("colStudentCode"),
    ctx.k("colHoTen"),
    ctx.k("colClass"),
    ctx.k("colAccountType"),
    ctx.k("colUnit"),
    ctx.k("colPostedAt"),
    ...labels.map((label) => sanitizeExcelText(label)),
    ctx.k("colFreeText"),
    ctx.k("colDiscussionLesson"),
  ]);

  const classTitle = cls?.title ?? "";
  const courseTitle = course?.title ?? "";
  const userById = new Map(ctx.users.map((user) => [user.id, user]));
  const userOrder = new Map<string, number>();
  sortResearchUsers(ctx).forEach((user, index) => userOrder.set(user.id, index));

  type DiscussionRow = {
    user: { id: string; name: string | null };
    lesson: (typeof sortedLessons)[number];
    values: DiscussionFieldValues | null;
    body: string;
    createdAt: Date;
  };

  const rows: DiscussionRow[] = [];
  for (const message of messages) {
    const user = message.userId ? userById.get(message.userId) : undefined;
    if (!user) continue;
    const lesson = lessonById.get(message.lessonId);
    if (!lesson) continue;
    rows.push({
      user,
      lesson,
      values: parseFieldValues(message.fields),
      body: message.body,
      createdAt: message.createdAt,
    });
  }

  rows.sort((a, b) => {
    const orderA = userOrder.get(a.user.id) ?? Number.MAX_SAFE_INTEGER;
    const orderB = userOrder.get(b.user.id) ?? Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  for (const row of rows) {
    const values = row.values;
    const lessonFields = fieldsByLesson.get(row.lesson.id) ?? [];
    const fieldValues = labels.map((label) => {
      if (!values) return "";
      const field = lessonFields.find((candidate) => candidate.label === label);
      if (!field) return "";
      const value = values[field.id];
      if (value === undefined) return "";
      if (field.kind === "NUMBER" && typeof value === "number") return value;
      return sanitizeExcelText(String(value));
    });

    sheet.addRow([
      sanitizeExcelText(ctx.codeByUser.get(row.user.id) ?? ""),
      sanitizeExcelText(row.user.name),
      sanitizeExcelText(classTitle),
      ctx.k("valueHS"),
      unitNumber(
        row.lesson.module.title,
        courseTitle,
        moduleIndexById.get(row.lesson.moduleId) ?? 0,
      ),
      formatDateTime(row.createdAt),
      ...fieldValues,
      values ? "" : sanitizeExcelText(row.body),
      sanitizeExcelText(row.lesson.title),
    ]);
  }
  applySheetStyling(sheet);
}
