import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { createTranslator } from "@/i18n";
import {
  addDiscussionSheet,
  addVideoSheet,
  unitNumber,
  type ResearchSheetContext,
} from "./classroom-excel-research";
import { prisma } from "./prisma";

vi.mock("./prisma", () => ({
  prisma: {
    course: { findUnique: vi.fn() },
    class: { findUnique: vi.fn() },
    module: { findMany: vi.fn() },
    lesson: { findMany: vi.fn() },
    discussionMessage: { findMany: vi.fn() },
    videoWatch: { findMany: vi.fn(), groupBy: vi.fn() },
    checkpointFirstAnswer: { findMany: vi.fn() },
    lessonProgress: { findMany: vi.fn() },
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
  completionRule?: string;
  completionThreshold?: number | null;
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
    completionRule: options.completionRule ?? "MANUAL",
    completionThreshold: options.completionThreshold ?? null,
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

type DiscussionFieldInput = { id: string; label: string; kind: "TEXT" | "NUMBER" };

type DiscussionLessonOptions = {
  id: string;
  title: string;
  sortOrder: number;
  moduleId?: string;
  moduleTitle?: string;
  moduleSortOrder?: number;
  sectionSortOrder?: number | null;
  fields?: DiscussionFieldInput[] | null;
};

function discussionLesson(options: DiscussionLessonOptions) {
  const moduleId = options.moduleId ?? "m1";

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
    discussionFields: options.fields ?? null,
  };
}

async function buildDiscussion(ctx: ResearchSheetContext) {
  const wb = new ExcelJS.Workbook();
  await addDiscussionSheet(wb, ctx);
  const sheet = wb.getWorksheet(k("sheetDiscussion"));
  if (!sheet) throw new Error("Thao-luan-co-o sheet not found");
  return sheet;
}

describe("unitNumber", () => {
  it("ưu tiên module ghi rõ Bài N, rồi khoá, rồi số đầu module, rồi thứ tự", () => {
    expect(unitNumber("Bài 7: X", "Khoá A", 1)).toBe(7);
    expect(unitNumber("bài 10", "Khoá A", 1)).toBe(10);
    expect(unitNumber("7. X", "Khoá A", 1)).toBe(7);
    expect(unitNumber("Chương một", "Khoá A", 4)).toBe(4);
  });

  it("khoá ghi Bài N khi module không ghi số", () => {
    expect(unitNumber("NỘI DUNG BÀI GIẢNG", "BÀI 6: TRÁCH NHIỆM XÃ HỘI", 3)).toBe(6);
  });

  it("module ghi Bài N thắng khoá", () => {
    expect(unitNumber("BÀI 33. MÁU", "SINH HỌC CƠ THỂ NGƯỜI", 1)).toBe(33);
    expect(unitNumber("Bài 7: Tài chính", "BÀI 6: X", 1)).toBe(7);
  });

  it("số đầu module thắng thứ tự module", () => {
    expect(unitNumber("7. Tài chính", "Khoá A", 2)).toBe(7);
  });

  it("chuẩn hoá NFC cho tiêu đề khoá gõ trên macOS (NFD)", () => {
    expect(unitNumber("NỘI DUNG BÀI GIẢNG", "BÀI 6: TRÁCH NHIỆM XÃ HỘI".normalize("NFD"), 3)).toBe(
      6,
    );
  });
});

describe("addVideoSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.course.findUnique).mockResolvedValue({ title: "" } as never);
    vi.mocked(prisma.class.findUnique).mockResolvedValue({ title: "Lớp 12B2" } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([{ id: "m1", sortOrder: 1 }] as never);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.videoWatch.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.videoWatch.groupBy).mockResolvedValue([] as never);
    vi.mocked(prisma.checkpointFirstAnswer.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([] as never);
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
        createdAt: new Date("2026-12-02T10:00:00Z"),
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

  it("cột E lấy số Bài từ khoá khi module không ghi số", async () => {
    vi.mocked(prisma.course.findUnique).mockResolvedValue({ title: "BÀI 6: X" } as never);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "Video 1", sortOrder: 1, moduleTitle: "NỘI DUNG" }),
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.getRow(2).getCell(5).value).toBe(6);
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
    expect(prisma.lessonProgress.findMany).not.toHaveBeenCalled();
  });

  it("tên bài bắt đầu bằng = bị chặn công thức", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "=SUM(A1:A2)", sortOrder: 1 }),
    ] as never);
    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.getRow(2).getCell(12).value).toBe("'=SUM(A1:A2)");
  });

  it("em COMPLETED trước khi có VideoWatch (bài WATCH_END 90) ⇒ G/H/I ước tính, J trống", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({
        id: "v1",
        title: "Video 1",
        sortOrder: 1,
        completionRule: "WATCH_END",
        completionThreshold: 90,
      }),
    ] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "COMPLETED",
        completedAt: new Date("2026-12-03T13:02:00Z"),
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Có (ước tính)");
    expect(row.getCell(8).value).toBe("≥90 (ước tính)");
    expect(row.getCell(9).value).toBe("03/12/2026 20:02 (ước tính)");
    expect(row.getCell(10).value).toBe("");
  });

  it("bài MANUAL đã COMPLETED ⇒ H trống, G và I ước tính", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "Video 1", sortOrder: 1, completionRule: "MANUAL" }),
    ] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "COMPLETED",
        completedAt: new Date("2026-12-03T13:02:00Z"),
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Có (ước tính)");
    expect(row.getCell(8).value).toBe("");
    expect(row.getCell(9).value).toBe("03/12/2026 20:02 (ước tính)");
  });

  it("có VideoWatch đã xem đủ ⇒ số thật, không hậu tố", async () => {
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
        createdAt: new Date("2026-12-02T10:00:00Z"),
      },
    ] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "COMPLETED",
        completedAt: new Date("2026-12-03T13:02:00Z"),
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Có");
    expect(row.getCell(8).value).toBe(100);
    expect(row.getCell(9).value).toBe("03/12/2026 20:02");
    expect(row.getCell(10).value).toBe(2);
  });

  it("VideoWatch chưa đủ, hoàn thành TRƯỚC khi bắt đầu đo ⇒ G và I ước tính, H và J là số thật", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "Video 1", sortOrder: 1 }),
    ] as never);
    vi.mocked(prisma.videoWatch.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        durationSec: 600,
        maxWatchedSec: 300,
        fullWatchedAt: null,
        rewatchCount: 1,
        createdAt: new Date("2026-12-05T10:00:00Z"),
      },
    ] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "COMPLETED",
        completedAt: new Date("2026-12-03T13:02:00Z"),
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Có (ước tính)");
    expect(row.getCell(8).value).toBe(50);
    expect(row.getCell(9).value).toBe("03/12/2026 20:02 (ước tính)");
    expect(row.getCell(10).value).toBe(1);
  });

  it("VideoWatch chưa đủ, hoàn thành SAU khi bắt đầu đo ⇒ Chưa, I trống, H/J là số thật", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "Video 1", sortOrder: 1 }),
    ] as never);
    vi.mocked(prisma.videoWatch.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        durationSec: 600,
        maxWatchedSec: 72,
        fullWatchedAt: null,
        rewatchCount: 0,
        createdAt: new Date("2026-12-02T10:00:00Z"),
      },
    ] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "COMPLETED",
        completedAt: new Date("2026-12-03T13:02:00Z"),
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Chưa");
    expect(row.getCell(8).value).toBe(12);
    expect(row.getCell(9).value).toBe("");
    expect(row.getCell(10).value).toBe(0);
  });

  it("LessonProgress IN_PROGRESS không có VideoWatch ⇒ Chưa, H/I/J trống", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({ id: "v1", title: "Video 1", sortOrder: 1 }),
    ] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "IN_PROGRESS",
        completedAt: null,
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Chưa");
    expect(row.getCell(8).value).toBe("");
    expect(row.getCell(9).value).toBe("");
    expect(row.getCell(10).value).toBe("");
  });

  it("COMPLETED sau khi bài đã bắt đầu ghi nhận, em chưa bấm phát (không có VideoWatch) ⇒ Chưa, H trống, I trống", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({
        id: "v1",
        title: "Video 1",
        sortOrder: 1,
        completionRule: "WATCH_END",
        completionThreshold: 90,
      }),
    ] as never);
    vi.mocked(prisma.videoWatch.groupBy).mockResolvedValue([
      { lessonId: "v1", _min: { createdAt: new Date("2026-12-02T10:00:00Z") } },
    ] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "COMPLETED",
        completedAt: new Date("2026-12-03T13:02:00Z"),
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Chưa");
    expect(row.getCell(8).value).toBe("");
    expect(row.getCell(9).value).toBe("");
    expect(row.getCell(10).value).toBe("");
  });

  it("em hoàn thành không xem, vài ngày sau mới bấm phát ⇒ Chưa, I trống", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({
        id: "v1",
        title: "Video 1",
        sortOrder: 1,
        completionRule: "WATCH_END",
        completionThreshold: 90,
      }),
    ] as never);
    vi.mocked(prisma.videoWatch.groupBy).mockResolvedValue([
      { lessonId: "v1", _min: { createdAt: new Date("2026-12-02T10:00:00Z") } },
    ] as never);
    vi.mocked(prisma.videoWatch.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        durationSec: 600,
        maxWatchedSec: 60,
        fullWatchedAt: null,
        rewatchCount: 0,
        createdAt: new Date("2026-12-06T10:00:00Z"),
      },
    ] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "COMPLETED",
        completedAt: new Date("2026-12-03T13:02:00Z"),
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Chưa");
    expect(row.getCell(8).value).toBe(10);
    expect(row.getCell(9).value).toBe("");
    expect(row.getCell(10).value).toBe(0);
  });

  it("COMPLETED trước khi bài bắt đầu ghi nhận, chưa có VideoWatch ⇒ Có (ước tính), ≥X (ước tính), I (ước tính)", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({
        id: "v1",
        title: "Video 1",
        sortOrder: 1,
        completionRule: "WATCH_END",
        completionThreshold: 90,
      }),
    ] as never);
    vi.mocked(prisma.videoWatch.groupBy).mockResolvedValue([
      { lessonId: "v1", _min: { createdAt: new Date("2026-12-05T10:00:00Z") } },
    ] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "COMPLETED",
        completedAt: new Date("2026-12-03T13:02:00Z"),
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Có (ước tính)");
    expect(row.getCell(8).value).toBe("≥90 (ước tính)");
    expect(row.getCell(9).value).toBe("03/12/2026 20:02 (ước tính)");
    expect(row.getCell(10).value).toBe("");
  });

  it("chưa ai trong hệ thống phát bài này (groupBy rỗng) ⇒ vẫn điền bù như cũ", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      videoLesson({
        id: "v1",
        title: "Video 1",
        sortOrder: 1,
        completionRule: "WATCH_END",
        completionThreshold: 90,
      }),
    ] as never);
    vi.mocked(prisma.videoWatch.groupBy).mockResolvedValue([] as never);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "v1",
        status: "COMPLETED",
        completedAt: new Date("2026-12-03T13:02:00Z"),
      },
    ] as never);

    const sheet = await buildSheet(context(["u1"], [{ id: "u1", name: "An" }]));
    const row = sheet.getRow(2);
    expect(row.getCell(7).value).toBe("Có (ước tính)");
    expect(row.getCell(8).value).toBe("≥90 (ước tính)");
    expect(row.getCell(9).value).toBe("03/12/2026 20:02 (ước tính)");
    expect(row.getCell(10).value).toBe("");
  });
});

describe("addDiscussionSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.course.findUnique).mockResolvedValue({ title: "" } as never);
    vi.mocked(prisma.class.findUnique).mockResolvedValue({ title: "Lớp 12B2" } as never);
    vi.mocked(prisma.module.findMany).mockResolvedValue([{ id: "m1", sortOrder: 1 }] as never);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([] as never);
  });

  it("một em đăng 2 lần ⇒ 2 dòng theo thời gian", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Thảo luận 1",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Quan điểm", kind: "TEXT" }],
      }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: { f1: "Lần hai" },
        createdAt: new Date("2026-12-04T09:00:00Z"),
      },
      {
        userId: "u1",
        lessonId: "d1",
        fields: { f1: "Lần một" },
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getRow(2).getCell(6).value).toBe("04/12/2026 15:00");
    expect(sheet.getRow(3).getCell(6).value).toBe("04/12/2026 16:00");
    expect(sheet.getRow(2).getCell(7).value).toBe("Lần một");
    expect(sheet.getRow(3).getCell(7).value).toBe("Lần hai");
  });
  it("tin gốc chữ tự do (fields null) trong bài có ô ⇒ cột ô trống, cột chữ tự do có body", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Thảo luận",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Quan điểm", kind: "TEXT" }],
      }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: null,
        body: "Bài viết tự do",
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
      {
        userId: "u1",
        lessonId: "d1",
        fields: { f1: "Có" },
        body: "",
        createdAt: new Date("2026-12-04T09:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getRow(2).getCell(7).value).toBe("");
    expect(sheet.getRow(2).getCell(8).value).toBe("Bài viết tự do");
    expect(sheet.getRow(3).getCell(7).value).toBe("Có");
    expect(sheet.getRow(3).getCell(8).value).toBe("");
  });

  it("dòng xếp theo Mã HS trước, rồi thời gian", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Thảo luận",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Quan điểm", kind: "TEXT" }],
      }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: { f1: "Sớm" },
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
      {
        userId: "u2",
        lessonId: "d1",
        fields: { f1: "Muộn" },
        createdAt: new Date("2026-12-04T09:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(
      context(
        ["u1", "u2"],
        [
          { id: "u1", name: "An" },
          { id: "u2", name: "Bình" },
        ],
        [
          ["u1", "12B2-10"],
          ["u2", "12B2-2"],
        ],
      ),
    );
    expect([2, 3].map((n) => sheet.getRow(n).getCell(1).value)).toEqual(["12B2-2", "12B2-10"]);
    expect([2, 3].map((n) => sheet.getRow(n).getCell(7).value)).toEqual(["Muộn", "Sớm"]);
  });

  it("reply và tin của người ngoài lớp không có trong truy vấn", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Thảo luận",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Ý kiến", kind: "TEXT" }],
      }),
    ] as never);

    await buildDiscussion(
      context(
        ["u1", "u2"],
        [
          { id: "u1", name: "An" },
          { id: "u2", name: "Bình" },
        ],
      ),
    );

    const call = vi.mocked(prisma.discussionMessage.findMany).mock.calls[0][0] as {
      where: { lessonId: unknown; parentId: unknown; userId: unknown };
    };
    expect(call.where.parentId).toBeNull();
    expect(call.where.userId).toEqual({ in: ["u1", "u2"] });
    expect(call.where.lessonId).toEqual({ in: ["d1"] });
  });

  it("bài thảo luận không có ô vẫn vào sheet; truy vấn chỉ chạy khi có bài và có thành viên", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({ id: "d1", title: "Thường", sortOrder: 1, fields: [] }),
      discussionLesson({ id: "d2", title: "Rỗng", sortOrder: 2, fields: null }),
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.rowCount).toBe(1);
    expect(sheet.getRow(1).getCell(6).value).toBe("Nộp lúc");
    expect(sheet.getRow(1).getCell(7).value).toBe("Nội dung chữ tự do (chưa tách ô)");
    expect(sheet.getRow(1).getCell(8).value).toBe("Tên mục");

    const call = vi.mocked(prisma.discussionMessage.findMany).mock.calls[0][0] as {
      where: { lessonId: unknown };
    };
    expect(call.where.lessonId).toEqual({ in: ["d1", "d2"] });

    vi.mocked(prisma.discussionMessage.findMany).mockClear();
    await buildDiscussion(context([], []));
    expect(prisma.discussionMessage.findMany).not.toHaveBeenCalled();
  });

  it("giá trị bắt đầu bằng = bị chặn công thức", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Thảo luận",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Ý kiến", kind: "TEXT" }],
      }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: { f1: "=SUM(A1:A2)" },
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.getRow(2).getCell(7).value).toBe("'=SUM(A1:A2)");
  });

  it("ô NUMBER ghi dạng số", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Thảo luận",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Số từ", kind: "NUMBER" }],
      }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: { f1: 42 },
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.getRow(2).getCell(7).value).toBe(42);
  });

  it("hai bài cùng nhãn ⇒ chung một cột; nhãn khác ⇒ cột riêng theo thứ tự xuất hiện", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Bài A",
        sortOrder: 1,
        fields: [
          { id: "a1", label: "Quan điểm", kind: "TEXT" },
          { id: "a2", label: "Dẫn chứng", kind: "TEXT" },
        ],
      }),
      discussionLesson({
        id: "d2",
        title: "Bài B",
        sortOrder: 2,
        fields: [
          { id: "b1", label: "Quan điểm", kind: "TEXT" },
          { id: "b2", label: "Phản biện", kind: "TEXT" },
        ],
      }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: { a1: "A1", a2: "A2" },
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
      {
        userId: "u1",
        lessonId: "d2",
        fields: { b1: "B1", b2: "B2" },
        createdAt: new Date("2026-12-04T09:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));

    expect(sheet.getRow(1).getCell(7).value).toBe("Quan điểm");
    expect(sheet.getRow(1).getCell(8).value).toBe("Dẫn chứng");
    expect(sheet.getRow(1).getCell(9).value).toBe("Phản biện");
    expect(sheet.getRow(1).getCell(10).value).toBe("Nội dung chữ tự do (chưa tách ô)");
    expect(sheet.getRow(1).getCell(11).value).toBe("Tên mục");

    expect(sheet.getRow(2).getCell(7).value).toBe("A1");
    expect(sheet.getRow(2).getCell(8).value).toBe("A2");
    expect(sheet.getRow(2).getCell(9).value).toBe("");
    expect(sheet.getRow(2).getCell(10).value).toBe("");
    expect(sheet.getRow(2).getCell(11).value).toBe("Bài A");

    expect(sheet.getRow(3).getCell(7).value).toBe("B1");
    expect(sheet.getRow(3).getCell(8).value).toBe("");
    expect(sheet.getRow(3).getCell(9).value).toBe("B2");
    expect(sheet.getRow(3).getCell(10).value).toBe("");
    expect(sheet.getRow(3).getCell(11).value).toBe("Bài B");
  });

  it("tiêu đề đúng thứ tự với nhãn tiếng Việt thật", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Thảo luận",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Quan điểm", kind: "TEXT" }],
      }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: { f1: "Có" },
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    const header = sheet.getRow(1);
    expect(header.getCell(1).value).toBe("Mã HS");
    expect(header.getCell(6).value).toBe("Nộp lúc");
    expect(header.getCell(7).value).toBe("Quan điểm");
    expect(header.getCell(8).value).toBe("Nội dung chữ tự do (chưa tách ô)");
    expect(header.getCell(9).value).toBe("Tên mục");
    expect(sheet.name).toBe(k("sheetDiscussion"));
  });

  it("Nộp lúc theo giờ Việt Nam", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Thảo luận",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Quan điểm", kind: "TEXT" }],
      }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: { f1: "Có" },
        createdAt: new Date("2026-12-04T14:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.getRow(2).getCell(6).value).toBe("04/12/2026 21:00");
  });

  it("bài thảo luận không có ô vẫn vào sheet; tin chữ tự do vào cột riêng, cột ô trống", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Có ô",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Quan điểm", kind: "TEXT" }],
      }),
      discussionLesson({ id: "d2", title: "Không ô", sortOrder: 2, fields: null }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d2",
        fields: null,
        body: "Bài viết tự do",
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.rowCount).toBe(2);
    expect(sheet.getRow(1).getCell(7).value).toBe("Quan điểm");
    expect(sheet.getRow(1).getCell(8).value).toBe("Nội dung chữ tự do (chưa tách ô)");
    expect(sheet.getRow(1).getCell(9).value).toBe("Tên mục");
    expect(sheet.getRow(2).getCell(7).value).toBe("");
    expect(sheet.getRow(2).getCell(8).value).toBe("Bài viết tự do");
    expect(sheet.getRow(2).getCell(9).value).toBe("Không ô");
  });

  it("tin có ô ⇒ cột chữ tự do trống", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({
        id: "d1",
        title: "Thảo luận",
        sortOrder: 1,
        fields: [{ id: "f1", label: "Quan điểm", kind: "TEXT" }],
      }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: { f1: "Có" },
        body: "",
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.getRow(2).getCell(7).value).toBe("Có");
    expect(sheet.getRow(2).getCell(8).value).toBe("");
    expect(sheet.getRow(2).getCell(9).value).toBe("Thảo luận");
  });

  it("body chữ tự do bắt đầu bằng = bị chặn công thức", async () => {
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      discussionLesson({ id: "d1", title: "Thảo luận", sortOrder: 1, fields: null }),
    ] as never);
    vi.mocked(prisma.discussionMessage.findMany).mockResolvedValue([
      {
        userId: "u1",
        lessonId: "d1",
        fields: null,
        body: "=SUM(A1:A2)",
        createdAt: new Date("2026-12-04T08:00:00Z"),
      },
    ] as never);

    const sheet = await buildDiscussion(context(["u1"], [{ id: "u1", name: "An" }]));
    expect(sheet.getRow(2).getCell(7).value).toBe("'=SUM(A1:A2)");
  });
});
