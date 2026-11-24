import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { createTranslator } from "@/i18n";
import type { AssignmentQuestion } from "./assignment-questions";
import { timeCell } from "./research-export-common";
import type { ResearchExportContext, ResearchLesson } from "./research-export-context";
import {
  addPerItemSheets,
  addSubmissionsSheet,
  attachmentFileName,
  loadSubmissionExportData,
  plainAnswerText,
  safeSheetName,
  type VersionRow,
} from "./research-export-submissions";

const prismaMock = vi.hoisted(() => ({
  submission: { findMany: vi.fn() },
  discussionMessage: { findMany: vi.fn() },
}));
vi.mock("./prisma", () => ({ prisma: prismaMock }));

const readSubmissionObjectMock = vi.hoisted(() => vi.fn());
vi.mock("@/utils/submission-content", () => ({
  readSubmissionObject: readSubmissionObjectMock,
  submissionContentKey: (courseId: string, assignmentId: string, userId: string) =>
    `courses/${courseId}/submissions/${assignmentId}/${userId}.json`,
}));

const t = createTranslator("vi");
const k = (key: string) => t(`teach.gradebook.excel.${key}`);

type LessonOptions = {
  id: string;
  type: string;
  code?: string;
  name?: string;
  unit?: number;
  assignment?: ResearchLesson["assignment"];
  discussionFields?: unknown;
};

function makeLesson(options: LessonOptions): ResearchLesson {
  return {
    id: options.id,
    title: `${options.code ?? "1.1"} ${options.name ?? "Bài"}`,
    code: options.code ?? "1.1",
    name: options.name ?? "Bài",
    unit: options.unit ?? 1,
    type: options.type,
    optional: false,
    moduleId: "m1",
    moduleTitle: "Bài 1",
    availableFrom: null,
    dueAt: null,
    quiz: null,
    assignment: options.assignment ?? null,
    discussionFields: options.discussionFields ?? null,
  };
}

function assignmentLesson(): ResearchLesson {
  return makeLesson({
    id: "l1",
    type: "ASSIGNMENT",
    assignment: { id: "a1", maxPoints: 10, questions: null, askRevisionReason: true },
  });
}

function makeContext(lessons: ResearchLesson[], origin?: string): ResearchExportContext {
  return {
    courseId: "c1",
    classId: "cls1",
    memberIds: ["u1", "u2"],
    users: [
      { id: "u1", name: "Nguyễn Văn An" },
      { id: "u2", name: "Trần Thị Bình" },
    ],
    codeByUser: new Map([
      ["u1", "HS01"],
      ["u2", "HS02"],
    ]),
    k,
    classTitle: "Lớp 10A",
    courseTitle: "Khoá học",
    lessons,
    ...(origin === undefined ? {} : { origin }),
  };
}

type VersionOverrides = {
  submissionId: string;
  assignmentId: string;
  lessonId: string;
  userId: string;
  versionNo: number;
  attachments?: { key: string; name: string }[];
  content?: unknown;
};

function versionRow(overrides: VersionOverrides): VersionRow {
  return {
    submittedAt: new Date("2026-03-01T02:00:00Z"),
    content: null,
    attachments: [],
    revisionReason: null,
    grade: null,
    feedback: null,
    gradedAt: null,
    ...overrides,
  };
}

function choiceQuestion(): AssignmentQuestion {
  return {
    id: "q2",
    prompt: "Chọn đáp án\nGiải thích thêm",
    inputKind: "CHOICE",
    maxPoints: 5,
    choice: {
      multiple: true,
      options: [
        { id: "o1", text: "Phương án A" },
        { id: "o2", text: "Phương án B" },
      ],
      allowOther: true,
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.submission.findMany.mockResolvedValue([]);
  prismaMock.discussionMessage.findMany.mockResolvedValue([]);
  readSubmissionObjectMock.mockResolvedValue(null);
});

describe("safeSheetName", () => {
  it("bỏ ký tự cấm, cắt còn 31 ký tự", () => {
    const name = safeSheetName(`A[B]:C*D?E/F\\G${"x".repeat(40)}`, new Set());
    expect(name.length).toBeLessThanOrEqual(31);
    expect(name.startsWith("ABCDEFG")).toBe(true);
    expect(name.includes("[")).toBe(false);
    expect(name.includes(":")).toBe(false);
  });

  it("rỗng ⇒ Sheet", () => {
    expect(safeSheetName("[]:*?/\\", new Set())).toBe("Sheet");
  });

  it("trùng tên ⇒ thêm (2), (3) và vẫn ≤ 31 ký tự", () => {
    const taken = new Set<string>(["Bài 1"]);
    expect(safeSheetName("Bài 1", taken)).toBe("Bài 1 (2)");
    expect(safeSheetName("Bài 1", taken)).toBe("Bài 1 (3)");
    const long = "y".repeat(31);
    const next = safeSheetName(long, new Set([long]));
    expect(next.length).toBeLessThanOrEqual(31);
    expect(next.endsWith(" (2)")).toBe(true);
  });
});

describe("safeSheetName với ExcelJS thật", () => {
  it("phân biệt hoa/thường ⇒ thêm (2) và addWorksheet không ném", () => {
    const wb = new ExcelJS.Workbook();
    const taken = new Set(wb.worksheets.map((sheet) => sheet.name));
    const first = safeSheetName("6.1 GHI CHÉP", taken);
    const second = safeSheetName("6.1 Ghi chép", taken);
    expect(first).toBe("6.1 GHI CHÉP");
    expect(second).toBe("6.1 Ghi chép (2)");
    expect(() => wb.addWorksheet(first)).not.toThrow();
    expect(() => wb.addWorksheet(second)).not.toThrow();
  });

  it("bỏ ' ở hai đầu sau khi cắt 31 ký tự", () => {
    const wb = new ExcelJS.Workbook();
    const taken = new Set(wb.worksheets.map((sheet) => sheet.name));
    const cut = safeSheetName(`1.2 ${"a".repeat(26)}'bc`, taken);
    const leading = safeSheetName("'1.3 Ghi chép", taken);
    expect(cut.length).toBeLessThanOrEqual(31);
    expect(cut.startsWith("'")).toBe(false);
    expect(cut.endsWith("'")).toBe(false);
    expect(leading.startsWith("'")).toBe(false);
    expect(() => wb.addWorksheet(cut)).not.toThrow();
    expect(() => wb.addWorksheet(leading)).not.toThrow();
  });

  it('"History" ⇒ "History (2)" và addWorksheet không ném', () => {
    const wb = new ExcelJS.Workbook();
    const taken = new Set(wb.worksheets.map((sheet) => sheet.name));
    const name = safeSheetName("History", taken);
    expect(name).toBe("History (2)");
    expect(() => wb.addWorksheet(name)).not.toThrow();
  });

  it("tránh 5 trang tính cũ dù khác hoa/thường", () => {
    const wb = new ExcelJS.Workbook();
    const legacy = ["Danh mục", "Tiến độ mục", "Kiểm tra từng lần", "Từng câu", "Bài nộp"];
    for (const name of legacy) wb.addWorksheet(name);
    const taken = new Set(wb.worksheets.map((sheet) => sheet.name));
    for (const name of legacy) {
      const added = safeSheetName(name.toUpperCase(), taken);
      expect(added.endsWith(" (2)")).toBe(true);
      expect(() => wb.addWorksheet(added)).not.toThrow();
    }
  });
});

describe("attachmentFileName", () => {
  it("một tệp: không có số thứ tự", () => {
    expect(attachmentFileName("HS01", 2, "1.1", 1, 0, 1, "Bài.PDF")).toBe("HS01_B2_1.1_ban1.pdf");
  });

  it("nhiều tệp: thêm số thứ tự", () => {
    expect(attachmentFileName("HS01", 2, "1.1", 3, 1, 2, "b.docx")).toBe("HS01_B2_1.1_ban3_2.docx");
  });

  it("tệp không có đuôi", () => {
    expect(attachmentFileName("HS01", 2, "1.1", 1, 0, 1, "README")).toBe("HS01_B2_1.1_ban1");
  });

  it("mã HS / mã mục rỗng ⇒ HS / muc", () => {
    expect(attachmentFileName("", 3, "", 2, 0, 1, "x.docx")).toBe("HS_B3_muc_ban2.docx");
  });
});

describe("plainAnswerText", () => {
  it("không có câu hỏi ⇒ đọc body doc legacy", () => {
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Em đã học bài" }] }],
    };
    expect(plainAnswerText(doc, null)).toBe("Em đã học bài");
  });

  it("SHORT, LONG và CHOICE theo thứ tự câu hỏi", () => {
    const questions: AssignmentQuestion[] = [
      { id: "q1", prompt: "Câu ngắn", inputKind: "SHORT", maxPoints: 2 },
      { id: "q3", prompt: "Câu dài", inputKind: "LONG", maxPoints: 3 },
      choiceQuestion(),
    ];
    const content = {
      answers: {
        q1: "Câu trả lời ngắn",
        q3: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Đoạn dài" }] }],
        },
        q2: { selected: ["o2", "o1"], other: "Ý khác", text: "Giải thích" },
      },
    };
    expect(plainAnswerText(content, questions)).toBe(
      "Câu 1: Câu trả lời ngắn\nCâu 2: Đoạn dài\nCâu 3: Phương án A; Phương án B; Khác: Ý khác — Giải thích",
    );
  });
});

describe("loadSubmissionExportData", () => {
  it("một dòng cho mỗi bản nộp; bản nộp legacy không có versions", async () => {
    prismaMock.submission.findMany.mockResolvedValue([
      {
        id: "s1",
        assignmentId: "a1",
        userId: "u1",
        submittedAt: new Date("2026-03-01T02:00:00Z"),
        attachments: null,
        grade: 8,
        feedback: "Tốt",
        gradedAt: new Date("2026-03-06T02:00:00Z"),
        versions: [
          {
            versionNo: 1,
            submittedAt: new Date("2026-03-01T02:00:00Z"),
            contentKey: "k1",
            attachments: [{ key: "files/a.docx", name: "a.docx" }],
            revisionReason: null,
            grade: null,
            feedback: null,
            gradedAt: null,
          },
          {
            versionNo: 2,
            submittedAt: new Date("2026-03-05T02:00:00Z"),
            contentKey: "k2",
            attachments: [],
            revisionReason: "Sửa lỗi",
            grade: 8,
            feedback: "Tốt",
            gradedAt: new Date("2026-03-06T02:00:00Z"),
          },
        ],
      },
      {
        id: "s2",
        assignmentId: "a1",
        userId: "u2",
        submittedAt: new Date("2026-03-03T02:00:00Z"),
        attachments: [{ key: "files/b.pdf", name: "b.pdf" }],
        grade: 7,
        feedback: "Ổn",
        gradedAt: new Date("2026-03-04T02:00:00Z"),
        versions: [],
      },
    ]);
    readSubmissionObjectMock.mockImplementation(async (key: string) => ({ key }));

    const rows = await loadSubmissionExportData(makeContext([assignmentLesson()]));

    expect(rows.map((row) => [row.userId, row.versionNo])).toEqual([
      ["u1", 1],
      ["u1", 2],
      ["u2", 1],
    ]);
    expect(rows[0].content).toEqual({ key: "k1" });
    expect(rows[2].content).toEqual({ key: "courses/c1/submissions/a1/u2.json" });
    expect(rows[2].attachments).toEqual([{ key: "files/b.pdf", name: "b.pdf" }]);
    expect(readSubmissionObjectMock).toHaveBeenCalledTimes(3);
  });

  it("hai bản dùng chung một khoá R2: chỉ đọc một lần", async () => {
    prismaMock.submission.findMany.mockResolvedValue([
      {
        id: "s1",
        assignmentId: "a1",
        userId: "u1",
        submittedAt: new Date("2026-03-01T02:00:00Z"),
        attachments: null,
        grade: null,
        feedback: null,
        gradedAt: null,
        versions: [
          {
            versionNo: 1,
            submittedAt: new Date("2026-03-01T02:00:00Z"),
            contentKey: "shared",
            attachments: [],
            revisionReason: null,
            grade: null,
            feedback: null,
            gradedAt: null,
          },
          {
            versionNo: 2,
            submittedAt: new Date("2026-03-02T02:00:00Z"),
            contentKey: "shared",
            attachments: [],
            revisionReason: null,
            grade: null,
            feedback: null,
            gradedAt: null,
          },
        ],
      },
    ]);
    readSubmissionObjectMock.mockResolvedValue({ ok: true });

    const rows = await loadSubmissionExportData(makeContext([assignmentLesson()]));

    expect(rows).toHaveLength(2);
    expect(readSubmissionObjectMock).toHaveBeenCalledTimes(1);
  });
});

describe("addSubmissionsSheet", () => {
  it("15 cột, không có cột Email", () => {
    const wb = new ExcelJS.Workbook();
    addSubmissionsSheet(wb, makeContext([assignmentLesson()]), []);
    const sheet = wb.getWorksheet(k("sheetSubmissions"));
    if (!sheet) throw new Error("missing sheet");

    const headers = Array.from({ length: 15 }, (_, index) =>
      String(sheet.getRow(1).getCell(index + 1).value),
    );
    expect(headers).toEqual([
      k("colStudentCode"),
      k("colHoTen"),
      k("colClass"),
      k("colAccountType"),
      k("colUnit"),
      k("colItemCode"),
      k("colVersionNo"),
      k("subColSubmittedAt"),
      k("colTextContent"),
      k("colAttachmentNames"),
      k("colAttachmentLinks"),
      k("colGrade"),
      k("colTeacherFeedback"),
      k("colFeedbackAt"),
      k("colRevisionReason"),
    ]);
    expect(headers.some((header) => /email/i.test(header))).toBe(false);
  });

  it("mỗi bản một dòng, theo mã HS rồi lượt; liên kết dùng ctx.origin", () => {
    const ctx = makeContext([assignmentLesson()], "https://nho.test");
    const rows = [
      versionRow({
        submissionId: "s1",
        assignmentId: "a1",
        lessonId: "l1",
        userId: "u2",
        versionNo: 1,
      }),
      versionRow({
        submissionId: "s1",
        assignmentId: "a1",
        lessonId: "l1",
        userId: "u1",
        versionNo: 2,
        attachments: [{ key: "k/2.pdf", name: "2.pdf" }],
      }),
      versionRow({
        submissionId: "s1",
        assignmentId: "a1",
        lessonId: "l1",
        userId: "u1",
        versionNo: 1,
        attachments: [{ key: "k/1.docx", name: "1.docx" }],
      }),
    ];
    const wb = new ExcelJS.Workbook();
    addSubmissionsSheet(wb, ctx, rows);
    const sheet = wb.getWorksheet(k("sheetSubmissions"));
    if (!sheet) throw new Error("missing sheet");

    expect(sheet.rowCount).toBe(4);
    expect(sheet.getRow(2).getCell(1).value).toBe("HS01");
    expect(sheet.getRow(2).getCell(7).value).toBe(1);
    expect(sheet.getRow(2).getCell(10).value).toBe("HS01_B1_1.1_ban1_1.docx");
    expect(sheet.getRow(2).getCell(11).value).toBe(
      "https://nho.test/api/submissions/s1/versions/1/files/0?name=HS01_B1_1.1_ban1_1.docx",
    );
    expect(sheet.getRow(3).getCell(7).value).toBe(2);
    expect(sheet.getRow(3).getCell(10).value).toBe("HS01_B1_1.1_ban2_1.pdf");
    expect(sheet.getRow(4).getCell(1).value).toBe("HS02");
  });

  it("link carries ?name= equal to the names column", () => {
    const ctx = makeContext([assignmentLesson()], "https://nho.test");
    const rows = [
      versionRow({
        submissionId: "s1",
        assignmentId: "a1",
        lessonId: "l1",
        userId: "u1",
        versionNo: 1,
        attachments: [{ key: "k/1.docx", name: "1.docx" }],
      }),
    ];
    const wb = new ExcelJS.Workbook();
    addSubmissionsSheet(wb, ctx, rows);
    const sheet = wb.getWorksheet(k("sheetSubmissions"));
    if (!sheet) throw new Error("missing sheet");

    const names = String(sheet.getRow(2).getCell(10).value);
    const links = String(sheet.getRow(2).getCell(11).value);
    expect(names).toBe("HS01_B1_1.1_ban1.docx");
    expect(links).toBe(
      "https://nho.test/api/submissions/s1/versions/1/files/0?name=HS01_B1_1.1_ban1.docx",
    );
  });

  it("ô 'Góp ý lúc' chỉ có khi có nhận xét", () => {
    const ctx = makeContext([assignmentLesson()]);
    const gradedAt = new Date("2026-03-06T02:00:00Z");
    const rows = [
      versionRow({
        submissionId: "s1",
        assignmentId: "a1",
        lessonId: "l1",
        userId: "u1",
        versionNo: 1,
        grade: 8,
        gradedAt,
        feedback: null,
      }),
      versionRow({
        submissionId: "s1",
        assignmentId: "a1",
        lessonId: "l1",
        userId: "u1",
        versionNo: 2,
        grade: 8,
        gradedAt,
        feedback: "Tốt",
      }),
    ];
    const wb = new ExcelJS.Workbook();
    addSubmissionsSheet(wb, ctx, rows);
    const sheet = wb.getWorksheet(k("sheetSubmissions"));
    if (!sheet) throw new Error("missing sheet");

    expect(sheet.getRow(2).getCell(12).value).toBe(8);
    expect(sheet.getRow(2).getCell(14).value).toBe("");
    expect(sheet.getRow(3).getCell(12).value).toBe(8);
    expect(sheet.getRow(3).getCell(14).value).toEqual(timeCell(gradedAt));
  });
});

describe("addPerItemSheets", () => {
  it("trang bài tập: cột theo câu hỏi, cột câu đã xoá, giá trị ô", async () => {
    const questions: AssignmentQuestion[] = [
      { id: "q1", prompt: "Điều em học được\n(ngắn gọn)", inputKind: "SHORT", maxPoints: 5 },
      choiceQuestion(),
    ];
    const lesson = makeLesson({
      id: "l1",
      type: "ASSIGNMENT",
      assignment: { id: "a1", maxPoints: 10, questions, askRevisionReason: true },
    });
    const ctx = makeContext([lesson]);
    const rows = [
      versionRow({
        submissionId: "s1",
        assignmentId: "a1",
        lessonId: "l1",
        userId: "u1",
        versionNo: 1,
        content: {
          answers: {
            q1: "Học được nhiều",
            q2: { selected: ["o1"], other: "Khác" },
            "old-q": "Bài cũ",
          },
        },
      }),
    ];
    const wb = new ExcelJS.Workbook();
    await addPerItemSheets(wb, ctx, rows, new Set(wb.worksheets.map((item) => item.name)));
    const sheet = wb.getWorksheet("1.1 Bài");
    if (!sheet) throw new Error("missing sheet");

    expect(sheet.getRow(1).getCell(8).value).toBe("Điều em học được");
    expect(sheet.getRow(1).getCell(9).value).toBe("Chọn đáp án");
    expect(String(sheet.getRow(1).getCell(14).value)).toContain("old-q");
    expect(String(sheet.getRow(1).getCell(14).value)).toContain("câu đã xoá");
    expect(sheet.getRow(2).getCell(8).value).toBe("Học được nhiều");
    expect(sheet.getRow(2).getCell(9).value).toBe("Phương án A; Khác: Khác");
    expect(sheet.getRow(2).getCell(14).value).toBe("Bài cũ");
  });

  it("rows follow sortResearchUsers order, not createdAt across students", async () => {
    const lesson = makeLesson({
      id: "l2",
      type: "DISCUSSION",
      code: "1.2",
      name: "Thảo luận",
      discussionFields: [
        { id: "f1", label: "Số buổi", kind: "NUMBER" },
        { id: "f2", label: "Ghi chú", kind: "TEXT" },
      ],
    });
    const ctx = makeContext([lesson]);
    prismaMock.discussionMessage.findMany.mockResolvedValue([
      {
        lessonId: "l2",
        userId: "u1",
        fields: { f1: "3", f2: "Ổn" },
        createdAt: new Date("2026-03-01T01:00:00Z"),
      },
      {
        lessonId: "l2",
        userId: "u2",
        fields: { f1: 5, f2: "Tốt" },
        createdAt: new Date("2026-03-02T01:00:00Z"),
      },
      {
        lessonId: "l2",
        userId: "u1",
        fields: { f1: 2, f2: "Lần hai" },
        createdAt: new Date("2026-03-03T01:00:00Z"),
      },
      {
        lessonId: "l2",
        userId: "u2",
        fields: null,
        createdAt: new Date("2026-03-04T01:00:00Z"),
      },
    ]);

    const wb = new ExcelJS.Workbook();
    await addPerItemSheets(wb, ctx, [], new Set(wb.worksheets.map((item) => item.name)));
    const sheet = wb.getWorksheet("1.2 Thảo luận");
    if (!sheet) throw new Error("missing sheet");

    expect(sheet.rowCount).toBe(4);
    expect(sheet.getRow(2).getCell(1).value).toBe("HS01");
    expect(sheet.getRow(2).getCell(6).value).toBe(1);
    expect(sheet.getRow(2).getCell(8).value).toBe(3);
    expect(typeof sheet.getRow(2).getCell(8).value).toBe("number");
    expect(sheet.getRow(2).getCell(9).value).toBe("Ổn");
    expect(sheet.getRow(3).getCell(1).value).toBe("HS01");
    expect(sheet.getRow(3).getCell(6).value).toBe(2);
    expect(sheet.getRow(4).getCell(1).value).toBe("HS02");
    expect(sheet.getRow(4).getCell(6).value).toBe(1);
    expect(sheet.getRow(4).getCell(8).value).toBe(5);
  });

  it("one discussionMessage.findMany for two discussion lessons", async () => {
    const first = makeLesson({
      id: "d1",
      type: "DISCUSSION",
      code: "1.4",
      name: "Thảo luận A",
      discussionFields: [{ id: "f1", label: "Ghi chú", kind: "TEXT" }],
    });
    const second = makeLesson({
      id: "d2",
      type: "DISCUSSION",
      code: "1.5",
      name: "Thảo luận B",
      discussionFields: [{ id: "f1", label: "Ghi chú", kind: "TEXT" }],
    });
    prismaMock.discussionMessage.findMany.mockResolvedValue([
      {
        lessonId: "d1",
        userId: "u1",
        fields: { f1: "A" },
        createdAt: new Date("2026-03-01T01:00:00Z"),
      },
      {
        lessonId: "d2",
        userId: "u2",
        fields: { f1: "B" },
        createdAt: new Date("2026-03-02T01:00:00Z"),
      },
    ]);

    const wb = new ExcelJS.Workbook();
    await addPerItemSheets(
      wb,
      makeContext([first, second]),
      [],
      new Set(wb.worksheets.map((item) => item.name)),
    );

    expect(prismaMock.discussionMessage.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.discussionMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          lessonId: { in: ["d1", "d2"] },
          userId: { in: ["u1", "u2"] },
          parentId: null,
        },
      }),
    );
    const sheetA = wb.getWorksheet("1.4 Thảo luận A");
    const sheetB = wb.getWorksheet("1.5 Thảo luận B");
    if (!sheetA || !sheetB) throw new Error("missing sheet");
    expect(sheetA.getRow(2).getCell(8).value).toBe("A");
    expect(sheetB.getRow(2).getCell(8).value).toBe("B");
  });

  it("bài gốc có userId null ⇒ không tạo dòng", async () => {
    const lesson = makeLesson({
      id: "l3",
      type: "DISCUSSION",
      code: "1.3",
      name: "Thảo luận",
      discussionFields: [{ id: "f1", label: "Ghi chú", kind: "TEXT" }],
    });
    const ctx = makeContext([lesson]);
    prismaMock.discussionMessage.findMany.mockResolvedValue([
      {
        lessonId: "l3",
        userId: null,
        fields: { f1: "Tài khoản đã xoá" },
        createdAt: new Date("2026-03-01T01:00:00Z"),
      },
      {
        lessonId: "l3",
        userId: "u1",
        fields: { f1: "Ổn" },
        createdAt: new Date("2026-03-02T01:00:00Z"),
      },
    ]);

    const wb = new ExcelJS.Workbook();
    await addPerItemSheets(wb, ctx, [], new Set(wb.worksheets.map((item) => item.name)));
    const sheet = wb.getWorksheet("1.3 Thảo luận");
    if (!sheet) throw new Error("missing sheet");

    expect(sheet.rowCount).toBe(2);
    expect(sheet.getRow(2).getCell(1).value).toBe("HS01");
  });

  it("tên trang tính trùng ⇒ thêm (2)", async () => {
    const lesson = makeLesson({
      id: "l2",
      type: "DISCUSSION",
      code: "1.2",
      name: "Thảo luận",
      discussionFields: [{ id: "f1", label: "Số buổi", kind: "NUMBER" }],
    });
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("1.2 Thảo luận");
    await addPerItemSheets(
      wb,
      makeContext([lesson]),
      [],
      new Set(wb.worksheets.map((item) => item.name)),
    );
    expect(wb.getWorksheet("1.2 Thảo luận (2)")).toBeDefined();
  });
});
