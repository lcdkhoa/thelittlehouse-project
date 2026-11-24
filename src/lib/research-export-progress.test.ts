import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { createTranslator } from "@/i18n";
import { formatDateTime } from "./classroom-excel";
import { prisma } from "./prisma";
import { addItemProgressSheet } from "./research-export-progress";
import type { ResearchExportContext, ResearchLesson } from "./research-export-context";

vi.mock("./prisma", () => ({
  prisma: {
    lessonProgress: { findMany: vi.fn() },
    lessonActivity: { findMany: vi.fn() },
    quizAttempt: { findMany: vi.fn() },
    submission: { findMany: vi.fn() },
    submissionVersion: { findMany: vi.fn() },
  },
}));

const t = createTranslator("vi");
const k = (key: string) => t(`teach.gradebook.excel.${key}`);

type LessonOptions = {
  id: string;
  type: string;
  unit?: number;
  optional?: boolean;
  dueAt?: Date | null;
  quiz?: ResearchLesson["quiz"];
  assignment?: ResearchLesson["assignment"];
};

function lesson(options: LessonOptions): ResearchLesson {
  return {
    id: options.id,
    title: options.id,
    code: options.id,
    name: `Mục ${options.id}`,
    unit: options.unit ?? 1,
    type: options.type,
    optional: options.optional ?? false,
    moduleId: "m1",
    moduleTitle: "Bài 1",
    availableFrom: null,
    dueAt: options.dueAt ?? null,
    quiz: options.quiz ?? null,
    assignment: options.assignment ?? null,
    discussionFields: null,
  };
}

function context(
  lessons: ResearchLesson[],
  memberIds = ["u1"],
  users: { id: string; name: string | null }[] = [{ id: "u1", name: "An" }],
): ResearchExportContext {
  return {
    courseId: "course-1",
    classId: "class-1",
    memberIds,
    users,
    codeByUser: new Map(memberIds.map((id) => [id, `HS${id}`] as [string, string])),
    k,
    classTitle: "Lớp 12B2",
    courseTitle: "Khoá học",
    lessons,
  };
}

async function buildSheet(ctx: ResearchExportContext): Promise<ExcelJS.Worksheet> {
  const wb = new ExcelJS.Workbook();
  await addItemProgressSheet(wb, ctx);
  const sheet = wb.getWorksheet(k("sheetItemProgress"));
  if (!sheet) throw new Error("Tien-do-theo-muc sheet not found");
  return sheet;
}

type QuizOptions = Partial<NonNullable<ResearchLesson["quiz"]>>;

function quiz(options: QuizOptions = {}): ResearchLesson["quiz"] {
  return { required: true, maxAttempts: 3, poolSize: null, questionCount: 3, ...options };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.lessonActivity.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.submission.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.submissionVersion.findMany).mockResolvedValue([] as never);
});

describe("addItemProgressSheet", () => {
  it("học sinh chưa làm gì: đúng 1 dòng chưa làm cho mỗi mục", async () => {
    const ctx = context([
      lesson({ id: "r1", type: "READING" }),
      lesson({ id: "q1", type: "QUIZ", quiz: quiz() }),
    ]);
    const sheet = await buildSheet(ctx);

    expect(sheet.rowCount).toBe(3);
    for (const rowNo of [2, 3]) {
      const row = sheet.getRow(rowNo);
      expect(row.getCell(9).value).toBe(1);
      expect(row.getCell(13).value).toBe(k("itemStatusNotStarted"));
      expect(row.getCell(14).value).toBe("");
      expect(row.getCell(15).value).toBe("");
    }
  });

  it("quiz có 3 lượt: ba dòng Lượt 1..3, đều hoàn thành", async () => {
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "q1",
        createdAt: new Date("2026-12-03T13:00:00Z"),
        passed: true,
      },
      {
        userId: "u1",
        lessonId: "q1",
        createdAt: new Date("2026-12-04T13:00:00Z"),
        passed: true,
      },
      {
        userId: "u1",
        lessonId: "q1",
        createdAt: new Date("2026-12-05T13:00:00Z"),
        passed: true,
      },
    ] as never);
    const sheet = await buildSheet(context([lesson({ id: "q1", type: "QUIZ", quiz: quiz() })]));

    expect(sheet.rowCount).toBe(4);
    expect([2, 3, 4].map((rowNo) => sheet.getRow(rowNo).getCell(9).value)).toEqual([1, 2, 3]);
    expect([2, 3, 4].map((rowNo) => sheet.getRow(rowNo).getCell(13).value)).toEqual([
      k("itemStatusCompleted"),
      k("itemStatusCompleted"),
      k("itemStatusCompleted"),
    ]);
  });

  it("lượt thi: Done at = startedAt + durationSeconds (không phải createdAt)", async () => {
    const startedAt = new Date("2026-12-03T13:00:00Z");
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "q1",
        createdAt: new Date("2026-12-03T15:00:00Z"),
        startedAt,
        durationSeconds: 3600,
        passed: true,
      },
    ] as never);
    const sheet = await buildSheet(context([lesson({ id: "q1", type: "QUIZ", quiz: quiz() })]));

    const doneAt = sheet.getRow(2).getCell(11).value;
    expect(doneAt).toBe(formatDateTime(new Date(startedAt.getTime() + 3_600_000)));
    expect(doneAt).not.toBe(formatDateTime(new Date("2026-12-03T15:00:00Z")));
  });

  it("lượt rớt ⇒ Đã chấm; lượt đậu ⇒ Hoàn thành", async () => {
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "q1",
        createdAt: new Date("2026-12-03T13:00:00Z"),
        passed: false,
      },
      {
        userId: "u1",
        lessonId: "q1",
        createdAt: new Date("2026-12-04T13:00:00Z"),
        passed: true,
      },
    ] as never);
    const sheet = await buildSheet(context([lesson({ id: "q1", type: "QUIZ", quiz: quiz() })]));

    expect(sheet.getRow(2).getCell(13).value).toBe(k("itemStatusGraded"));
    expect(sheet.getRow(3).getCell(13).value).toBe(k("itemStatusCompleted"));
  });

  it("assignment có 2 phiên bản: đã nộp và đã chấm", async () => {
    vi.mocked(prisma.submission.findMany).mockResolvedValue([
      {
        id: "s1",
        assignmentId: "a1",
        userId: "u1",
        status: "SUBMITTED",
        submittedAt: new Date("2026-12-03T13:00:00Z"),
        grade: null,
      },
    ] as never);
    vi.mocked(prisma.submissionVersion.findMany).mockResolvedValue([
      {
        submissionId: "s1",
        versionNo: 1,
        submittedAt: new Date("2026-12-03T13:00:00Z"),
        grade: null,
        gradedAt: null,
      },
      {
        submissionId: "s1",
        versionNo: 2,
        submittedAt: new Date("2026-12-04T13:00:00Z"),
        grade: 8,
        gradedAt: new Date("2026-12-05T13:00:00Z"),
      },
    ] as never);
    const sheet = await buildSheet(
      context([
        lesson({
          id: "a1",
          type: "ASSIGNMENT",
          assignment: { id: "a1", maxPoints: 10, questions: null, askRevisionReason: false },
        }),
      ]),
    );

    expect(sheet.rowCount).toBe(3);
    expect([2, 3].map((rowNo) => sheet.getRow(rowNo).getCell(9).value)).toEqual([1, 2]);
    expect([2, 3].map((rowNo) => sheet.getRow(rowNo).getCell(13).value)).toEqual([
      k("itemStatusSubmitted"),
      k("itemStatusGraded"),
    ]);
  });

  it("bài nộp cũ không có phiên bản: một dòng từ Submission", async () => {
    vi.mocked(prisma.submission.findMany).mockResolvedValue([
      {
        id: "s1",
        assignmentId: "a1",
        userId: "u1",
        status: "GRADED",
        submittedAt: new Date("2026-12-03T13:00:00Z"),
        grade: 8,
      },
    ] as never);
    const sheet = await buildSheet(
      context([
        lesson({
          id: "a1",
          type: "ASSIGNMENT",
          assignment: { id: "a1", maxPoints: 10, questions: null, askRevisionReason: false },
        }),
      ]),
    );

    expect(sheet.rowCount).toBe(2);
    expect(sheet.getRow(2).getCell(9).value).toBe(1);
    expect(sheet.getRow(2).getCell(13).value).toBe(k("itemStatusGraded"));
    expect(sheet.getRow(2).getCell(11).value).toBe("03/12/2026 20:00");
  });

  it("phút và lượt vào chỉ ở dòng Lượt 1; làm tròn 90 giây = 2 phút", async () => {
    vi.mocked(prisma.lessonActivity.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "q1",
        firstOpenedAt: new Date("2026-12-01T13:00:00Z"),
        visitCount: 5,
        activeSeconds: 90,
      },
    ] as never);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      { userId: "u1", lessonId: "q1", createdAt: new Date("2026-12-03T13:00:00Z") },
      { userId: "u1", lessonId: "q1", createdAt: new Date("2026-12-04T13:00:00Z") },
    ] as never);
    const sheet = await buildSheet(context([lesson({ id: "q1", type: "QUIZ", quiz: quiz() })]));

    expect(sheet.getRow(2).getCell(14).value).toBe(2);
    expect(sheet.getRow(2).getCell(15).value).toBe(5);
    expect(sheet.getRow(3).getCell(14).value).toBe("");
    expect(sheet.getRow(3).getCell(15).value).toBe("");
    expect([2, 3].map((rowNo) => sheet.getRow(rowNo).getCell(10).value)).toEqual([
      "01/12/2026 20:00",
      "01/12/2026 20:00",
    ]);
  });

  it("lớp 0 thành viên: chỉ có tiêu đề và không truy vấn", async () => {
    const sheet = await buildSheet(context([lesson({ id: "r1", type: "READING" })], [], []));
    expect(sheet.rowCount).toBe(1);
    expect(prisma.lessonProgress.findMany).not.toHaveBeenCalled();
  });

  it("truy vấn giới hạn theo ctx.memberIds", async () => {
    await buildSheet(
      context(
        [lesson({ id: "r1", type: "READING" })],
        ["u1", "u2"],
        [
          { id: "u1", name: "An" },
          { id: "u2", name: "Bình" },
        ],
      ),
    );

    const call = vi.mocked(prisma.lessonProgress.findMany).mock.calls[0]?.[0] as
      { where: { userId: { in: string[] } } } | undefined;
    expect(call?.where.userId.in).toEqual(["u1", "u2"]);
  });
});
