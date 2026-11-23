import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { createTranslator } from "@/i18n";
import {
  addVideoSheet,
  moduleLessonNumber,
  type ResearchSheetContext,
} from "./classroom-excel-research";
import { prisma } from "./prisma";

vi.mock("./prisma", () => ({
  prisma: {
    class: { findUnique: vi.fn() },
    module: { findMany: vi.fn() },
    lesson: { findMany: vi.fn() },
    videoWatch: { findMany: vi.fn() },
    checkpointFirstAnswer: { findMany: vi.fn() },
  },
}));

const t = createTranslator("vi");
const k = (key: string) => t(`teach.gradebook.excel.${key}`);

type VideoLessonOptions = {
  id: string;
  title: string;
  sortOrder: number;
  moduleId?: string;
  moduleTitle?: string;
  moduleSortOrder?: number;
  sectionSortOrder?: number | null;
  checkpoints?: number;
};

function videoLesson(options: VideoLessonOptions) {
  const moduleId = options.moduleId ?? "m1";
  const questions = Array.from({ length: options.checkpoints ?? 0 }, (_, index) => ({
    id: `${options.id}-q${index + 1}`,
  }));

  return {
    id: options.id,
    title: options.title,
    sortOrder: options.sortOrder,
    moduleId,
    module: {
      title: options.moduleTitle ?? "Bài 1: Mở đầu",
      sortOrder: options.moduleSortOrder ?? 1,
    },
    section: options.sectionSortOrder == null ? null : { sortOrder: options.sectionSortOrder },
    quiz: options.checkpoints == null ? null : { questions },
  };
}

function context(
  memberIds: string[],
  users: { id: string; name: string | null }[],
  codes: [string, string][] = [],
): ResearchSheetContext {
  return {
    courseId: "course-1",
    classId: "class-1",
    memberIds,
    users,
    codeByUser: new Map(codes),
    k,
  };
}

async function buildSheet(ctx: ResearchSheetContext) {
  const wb = new ExcelJS.Workbook();
  await addVideoSheet(wb, ctx);
  const sheet = wb.getWorksheet(k("sheetVideo"));
  if (!sheet) throw new Error("Xem-video sheet not found");
  return sheet;
}

describe("moduleLessonNumber", () => {
  it("lấy số bài từ tiêu đề module hoặc fallback thứ tự module", () => {
    expect(moduleLessonNumber("Bài 7: X", 1)).toBe(7);
    expect(moduleLessonNumber("bài 10", 1)).toBe(10);
    expect(moduleLessonNumber("7. X", 1)).toBe(7);
    expect(moduleLessonNumber("Chương một", 3)).toBe(3);
  });
});

describe("addVideoSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.class.findUnique).mockResolvedValue({ title: "Lớp 12B2" } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([{ id: "m1", sortOrder: 1 }] as never);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.videoWatch.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.checkpointFirstAnswer.findMany).mockResolvedValue([] as never);
  });

  it("em chưa xem vẫn có dòng: Chưa · 0 · '' · 0 · ''", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "Video 1", sortOrder: 1 }),
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "Nguyễn Văn An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(4).value).toBe("HS");
    expect(row.getCell(7).value).toBe("Chưa");
    expect(row.getCell(8).value).toBe(0);
    expect(row.getCell(9).value).toBe("");
    expect(row.getCell(10).value).toBe(0);
    expect(row.getCell(11).value).toBe("");
  });

  it("đã xem đủ: Có · 100 · dd/mm/yyyy hh:mm giờ VN", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "Video 1", sortOrder: 1 }),
    ] as never);
    vi.mocked(prisma.videoWatch.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        durationSec: 600,
        maxWatchedSec: 600,
        fullWatchedAt: new Date("2026-12-03T13:02:00Z"),
        rewatchCount: 2,
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "Nguyễn Văn An" }]));
    expect(sheet.getRow(1).getCell(1).value).toBe("Mã HS");
    expect(sheet.getRow(1).getCell(7).value).toBe("Đã xem hết đoạn");
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Có");
    expect(row.getCell(8).value).toBe(100);
    expect(row.getCell(9).value).toBe("03/12/2026 20:02");
    expect(row.getCell(10).value).toBe(2);
  });

  it("đoạn đánh số lại theo từng module", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      { id: "m1", sortOrder: 1 },
      { id: "m2", sortOrder: 2 },
    ] as never);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "a1", title: "A1", sortOrder: 1, moduleId: "m1", moduleSortOrder: 1 }),
      videoLesson({ id: "a2", title: "A2", sortOrder: 2, moduleId: "m1", moduleSortOrder: 1 }),
      videoLesson({ id: "b1", title: "B1", sortOrder: 1, moduleId: "m2", moduleSortOrder: 2 }),
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    expect([2, 3, 4].map((n) => sheet.getRow(n).getCell(6).value)).toEqual([1, 2, 1]);
  });

  it("thứ tự bài theo module → section (không section trước) → sortOrder", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "s2", title: "Section 2", sortOrder: 4, sectionSortOrder: 2 }),
      videoLesson({ id: "none", title: "No section", sortOrder: 9 }),
      videoLesson({ id: "s1", title: "Section 1", sortOrder: 7, sectionSortOrder: 1 }),
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    expect([2, 3, 4].map((n) => sheet.getRow(n).getCell(12).value)).toEqual([
      "No section",
      "Section 1",
      "Section 2",
    ]);
  });

  it("Bài lấy từ 'Bài 7: …' và fallback thứ tự module", async () => {
    vi.mocked(prisma.module.findMany).mockResolvedValue([
      { id: "m1", sortOrder: 1 },
      { id: "m2", sortOrder: 2 },
    ] as never);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({
        id: "b",
        title: "B",
        sortOrder: 1,
        moduleId: "m2",
        moduleTitle: "Chương một",
        moduleSortOrder: 2,
      }),
      videoLesson({
        id: "a",
        title: "A",
        sortOrder: 1,
        moduleId: "m1",
        moduleTitle: "Bài 7: Tài chính",
        moduleSortOrder: 1,
      }),
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    expect([2, 3].map((n) => sheet.getRow(n).getCell(5).value)).toEqual([7, 2]);
  });

  it("cột K: có câu sai lần đầu ⇒ 0; đủ đúng ⇒ 1", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "wrong", title: "Wrong", sortOrder: 1, checkpoints: 2 }),
      videoLesson({ id: "right", title: "Right", sortOrder: 2, checkpoints: 2 }),
    ] as never);
    vi.mocked(prisma.checkpointFirstAnswer.findMany).mockResolvedValue([
      { userId: "u1", lessonId: "wrong", ordinal: 1, correct: false },
      { userId: "u1", lessonId: "wrong", ordinal: 2, correct: true },
      { userId: "u1", lessonId: "right", ordinal: 1, correct: true },
      { userId: "u1", lessonId: "right", ordinal: 2, correct: true },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.getRow(2).getCell(11).value).toBe(0);
    expect(sheet.getRow(3).getCell(11).value).toBe(1);
  });

  it("Loại tài khoản luôn HS", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "Video", sortOrder: 1 }),
    ] as never);
    const sheet = await buildSheet(
      context(
        ["u1", "u2"],
        [
          { id: "u1", name: "An" },
          { id: "u2", name: "Bình" },
        ],
      ),
    );
    expect([2, 3].map((n) => sheet.getRow(n).getCell(4).value)).toEqual(["HS", "HS"]);
  });

  it("xếp học sinh: có mã trước theo mã (12B2-2 trước 12B2-10), không mã sau theo tên", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "Video", sortOrder: 1 }),
    ] as never);
    const sheet = await buildSheet(
      context(
        ["u1", "u2", "u3", "u4"],
        [
          { id: "u1", name: "A" },
          { id: "u2", name: "B" },
          { id: "u3", name: "An" },
          { id: "u4", name: "Bình" },
        ],
        [
          ["u1", "12B2-10"],
          ["u2", "12B2-2"],
        ],
      ),
    );
    expect([2, 3].map((n) => sheet.getRow(n).getCell(1).value)).toEqual(["12B2-2", "12B2-10"]);
    expect([4, 5].map((n) => sheet.getRow(n).getCell(2).value)).toEqual(["An", "Bình"]);
  });

  it("lớp rỗng hoặc khoá không có video ⇒ chỉ có hàng tiêu đề, không gọi videoWatch.findMany", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([] as never);
    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.rowCount).toBe(1);
    expect(prisma.videoWatch.findMany).not.toHaveBeenCalled();
    expect(prisma.checkpointFirstAnswer.findMany).not.toHaveBeenCalled();
  });

  it("tên bài bắt đầu bằng = bị chặn công thức", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "=SUM(A1:A2)", sortOrder: 1 }),
    ] as never);
    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.getRow(2).getCell(12).value).toBe("'=SUM(A1:A2)");
  });
});
