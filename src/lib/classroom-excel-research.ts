import type ExcelJS from "exceljs";
import { applySheetStyling, formatDateTime, sanitizeExcelText } from "./classroom-excel";
import { prisma } from "./prisma";
import { checkpointColumn, watchedPct } from "./video-watch";

export type ResearchSheetContext = {
  courseId: string;
  classId: string;
  memberIds: string[];
  users: { id: string; name: string | null }[];
  codeByUser: Map<string, string>;
  k: (key: string) => string;
};

type VideoWatchRow = {
  userId: string;
  lessonId: string;
  durationSec: number;
  maxWatchedSec: number;
  fullWatchedAt: Date | null;
  rewatchCount: number;
};

type CheckpointAnswerRow = {
  userId: string;
  lessonId: string;
  ordinal: number;
  correct: boolean;
};

const VI_COLLATOR = new Intl.Collator("vi", { numeric: true });

/** "Bài 7: Tài chính" → 7; "7. Tài chính" → 7; "Tài chính" → moduleIndex (1-based). */
export function moduleLessonNumber(moduleTitle: string, moduleIndex: number): number {
  const match = /^\s*(?:bài\s*)?(\d+)/i.exec(moduleTitle ?? "");
  if (!match) return moduleIndex;
  const digits = match[1];
  if (!digits) return moduleIndex;
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : moduleIndex;
}

export async function addVideoSheet(
  wb: ExcelJS.Workbook,
  ctx: ResearchSheetContext,
): Promise<void> {
  const [cls, modules, lessons] = await Promise.all([
    prisma.class.findUnique({ where: { id: ctx.classId }, select: { title: true } }),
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
  if (ctx.memberIds.length > 0 && lessonIds.length > 0) {
    [watches, answers] = await Promise.all([
      prisma.videoWatch.findMany({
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
          rewatchCount: true,
        },
      }),
      prisma.checkpointFirstAnswer.findMany({
        where: {
          userId: { in: ctx.memberIds },
          lessonId: { in: lessonIds },
        },
        select: { userId: true, lessonId: true, ordinal: true, correct: true },
      }),
    ]);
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

  const sortedLessons = [...lessons].sort((a, b) => {
    const byModule = a.module.sortOrder - b.module.sortOrder;
    if (byModule !== 0) return byModule;
    const bySection = (a.section?.sortOrder ?? -1) - (b.section?.sortOrder ?? -1);
    if (bySection !== 0) return bySection;
    return a.sortOrder - b.sortOrder;
  });

  const segmentById = new Map<string, number>();
  const segmentCountByModule = new Map<string, number>();
  for (const lesson of sortedLessons) {
    const segment = (segmentCountByModule.get(lesson.moduleId) ?? 0) + 1;
    segmentCountByModule.set(lesson.moduleId, segment);
    segmentById.set(lesson.id, segment);
  }

  const memberIdSet = new Set(ctx.memberIds);
  const codeEntries = ctx.users
    .filter((user) => memberIdSet.has(user.id))
    .map((user) => ({ user, code: ctx.codeByUser.get(user.id) ?? "" }));

  const sortedUsers = [
    ...codeEntries
      .filter((entry) => entry.code.length > 0)
      .sort((a, b) => VI_COLLATOR.compare(a.code, b.code))
      .map((entry) => entry.user),
    ...codeEntries
      .filter((entry) => entry.code.length === 0)
      .sort((a, b) => VI_COLLATOR.compare(a.user.name ?? "", b.user.name ?? ""))
      .map((entry) => entry.user),
  ];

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
  for (const user of sortedUsers) {
    const code = ctx.codeByUser.get(user.id) ?? "";
    for (const lesson of sortedLessons) {
      const key = `${user.id}:${lesson.id}`;
      const watch = watchByKey.get(key);
      const totalCheckpoints = lesson.quiz?.questions.length ?? 0;
      const lessonAnswers = answersByKey.get(key) ?? [];
      sheet.addRow([
        sanitizeExcelText(code),
        sanitizeExcelText(user.name),
        sanitizeExcelText(classTitle),
        ctx.k("valueHS"),
        moduleLessonNumber(lesson.module.title, moduleIndexById.get(lesson.moduleId) ?? 0),
        segmentById.get(lesson.id) ?? 1,
        watch?.fullWatchedAt ? ctx.k("valueYes") : ctx.k("valueNo"),
        watch ? watchedPct(watch.maxWatchedSec, watch.durationSec) : 0,
        watch?.fullWatchedAt ? formatDateTime(watch.fullWatchedAt) : "",
        watch?.rewatchCount ?? 0,
        checkpointColumn(totalCheckpoints, lessonAnswers) ?? "",
        sanitizeExcelText(lesson.title),
      ]);
    }
  }
  applySheetStyling(sheet);
}
