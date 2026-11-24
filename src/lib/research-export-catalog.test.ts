import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { createTranslator } from "@/i18n";
import { addCatalogSheet } from "./research-export-catalog";
import type { ResearchExportContext, ResearchLesson } from "./research-export-context";
vi.mock("./prisma", () => ({ prisma: {} }));

const t = createTranslator("vi");
const k = (key: string) => t(`teach.gradebook.excel.${key}`);

type LessonOptions = {
  id: string;
  type: string;
  title?: string;
  code?: string;
  name?: string;
  unit?: number;
  optional?: boolean;
  availableFrom?: Date | null;
  dueAt?: Date | null;
  quiz?: ResearchLesson["quiz"];
  assignment?: ResearchLesson["assignment"];
  discussionFields?: unknown;
};

function lesson(options: LessonOptions): ResearchLesson {
  return {
    id: options.id,
    title: options.title ?? "1. Mục",
    code: options.code ?? "1",
    name: options.name ?? "Mục",
    unit: options.unit ?? 1,
    type: options.type,
    optional: options.optional ?? false,
    moduleId: "m1",
    moduleTitle: "Bài 1",
    availableFrom: options.availableFrom ?? null,
    dueAt: options.dueAt ?? null,
    quiz: options.quiz ?? null,
    assignment: options.assignment ?? null,
    discussionFields: options.discussionFields ?? null,
  };
}

function context(lessons: ResearchLesson[]): ResearchExportContext {
  return {
    courseId: "course-1",
    classId: "class-1",
    memberIds: ["u1"],
    users: [{ id: "u1", name: "Nguyễn Văn An" }],
    codeByUser: new Map([["u1", "HS01"]]),
    k,
    classTitle: "Lớp 12B2",
    courseTitle: "Khoá học",
    lessons,
  };
}

function buildSheet(ctx: ResearchExportContext): ExcelJS.Worksheet {
  const wb = new ExcelJS.Workbook();
  addCatalogSheet(wb, ctx);
  const sheet = wb.getWorksheet(k("sheetCatalog"));
  if (!sheet) throw new Error("Danh-muc-muc sheet not found");
  return sheet;
}

function values(row: ExcelJS.Row, count: number): unknown[] {
  return Array.from({ length: count }, (_, index) => row.getCell(index + 1).value);
}

describe("addCatalogSheet", () => {
  it("ghi đúng thứ tự tiêu đề 9 cột và ô đầu tiên là số bài", () => {
    const sheet = buildSheet(context([lesson({ id: "l1", type: "READING", unit: 7 })]));
    expect(values(sheet.getRow(1), 9)).toEqual([
      k("colUnit"),
      k("colItemCode"),
      k("colItemName"),
      k("colRequired"),
      k("colItemType"),
      k("colAllowedAttempts"),
      k("colOpensAt"),
      k("colDueAt"),
      k("colQuestionCount"),
    ]);
    expect(sheet.getRow(2).getCell(1).value).toBe(7);
  });

  it("Bắt buộc / Tự chọn theo mục và quiz.required", () => {
    const sheet = buildSheet(
      context([
        lesson({ id: "l1", type: "READING" }),
        lesson({ id: "l2", type: "READING", optional: true }),
        lesson({
          id: "l3",
          type: "QUIZ",
          quiz: { required: false, maxAttempts: 2, poolSize: null, questionCount: 3 },
        }),
        lesson({
          id: "l4",
          type: "QUIZ",
          quiz: { required: true, maxAttempts: 2, poolSize: null, questionCount: 3 },
        }),
      ]),
    );
    expect([2, 3, 4, 5].map((rowNo) => sheet.getRow(rowNo).getCell(4).value)).toEqual([
      k("valRequired"),
      k("valOptional"),
      k("valOptional"),
      k("valRequired"),
    ]);
  });

  it("dịch loại mục, gồm thảo luận có ô và bài tập nhiều câu", () => {
    const sheet = buildSheet(
      context([
        lesson({ id: "r", type: "READING" }),
        lesson({ id: "v", type: "VIDEO" }),
        lesson({ id: "a", type: "AUDIO" }),
        lesson({ id: "q", type: "QUIZ" }),
        lesson({ id: "as", type: "ASSIGNMENT" }),
        lesson({ id: "d", type: "DISCUSSION" }),
        lesson({
          id: "df",
          type: "DISCUSSION",
          discussionFields: [{ id: "f1", label: "A" }],
        }),
        lesson({
          id: "aq",
          type: "ASSIGNMENT",
          assignment: {
            id: "a1",
            maxPoints: 10,
            questions: [{ id: "q1" }],
            askRevisionReason: false,
          },
        }),
        lesson({ id: "x", type: "UNKNOWN" }),
      ]),
    );
    expect(
      [2, 3, 4, 5, 6, 7, 8, 9, 10].map((rowNo) => sheet.getRow(rowNo).getCell(5).value),
    ).toEqual([
      k("itemTypeReading"),
      k("itemTypeVideo"),
      k("itemTypeAudio"),
      k("itemTypeQuiz"),
      k("itemTypeAssignment"),
      k("itemTypeDiscussion"),
      k("itemTypeDiscussionFields"),
      k("itemTypeAssignmentQuestions"),
      "UNKNOWN",
    ]);
  });

  it("quiz không giới hạn lượt, assignment luôn không giới hạn", () => {
    const sheet = buildSheet(
      context([
        lesson({
          id: "q",
          type: "QUIZ",
          quiz: { required: true, maxAttempts: null, poolSize: null, questionCount: 3 },
        }),
        lesson({
          id: "as1",
          type: "ASSIGNMENT",
          assignment: {
            id: "as1",
            maxPoints: 10,
            questions: null,
            askRevisionReason: false,
          },
        }),
        lesson({ id: "r", type: "READING" }),
      ]),
    );
    expect([2, 3, 4].map((rowNo) => sheet.getRow(rowNo).getCell(6).value)).toEqual([
      k("valUnlimited"),
      k("valUnlimited"),
      "",
    ]);
  });

  it("poolSize thắng questionCount", () => {
    const sheet = buildSheet(
      context([
        lesson({
          id: "q1",
          type: "QUIZ",
          quiz: { required: true, maxAttempts: 1, poolSize: 10, questionCount: 5 },
        }),
        lesson({
          id: "q2",
          type: "QUIZ",
          quiz: { required: true, maxAttempts: 1, poolSize: null, questionCount: 5 },
        }),
      ]),
    );
    expect([2, 3].map((rowNo) => sheet.getRow(rowNo).getCell(9).value)).toEqual([10, 5]);
  });

  it("khoá rỗng chỉ có dòng tiêu đề", () => {
    const sheet = buildSheet(context([]));
    expect(sheet.rowCount).toBe(1);
  });
});
