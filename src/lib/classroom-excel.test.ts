import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  buildClassroomWorkbook,
  sanitizeExcelText,
  formatDuration,
  formatDateTime,
  formatDateStamp,
  slugifyFilePart,
} from "./classroom-excel";
import { createTranslator } from "@/i18n";
import { buildGradebook } from "./gradebook";
import { getCourseProgress } from "./course-progress";
import { getClassMemberIds } from "./class-roster";
import { prisma } from "./prisma";
import { getCodeMap } from "./student-code-service";
import { addDiscussionSheet, addVideoSheet } from "./classroom-excel-research";
import { addResearchExportSheets } from "./research-export";

vi.mock("./gradebook", () => ({ buildGradebook: vi.fn() }));
vi.mock("./course-progress", () => ({ getCourseProgress: vi.fn() }));
vi.mock("./class-roster", () => ({ getClassMemberIds: vi.fn() }));
vi.mock("./student-code-service", () => ({ getCodeMap: vi.fn() }));
vi.mock("./classroom-excel-research", () => ({
  addVideoSheet: vi.fn(),
  addDiscussionSheet: vi.fn(),
}));
vi.mock("./research-export", () => ({ addResearchExportSheets: vi.fn() }));
vi.mock("./prisma", () => ({
  prisma: {
    user: { findMany: vi.fn() },
    classMembership: { findMany: vi.fn() },
    enrollment: { findMany: vi.fn() },
    lesson: { findMany: vi.fn() },
    quizAttempt: { findMany: vi.fn() },
    lessonActivity: { findMany: vi.fn() },
    lessonProgress: { findMany: vi.fn() },
  },
}));

const OPTS = { t: createTranslator("vi"), creator: "Nhà Nhỏ" };

describe("classroom-excel utilities", () => {
  it("sanitizes text to prevent formula injection", () => {
    expect(sanitizeExcelText("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)");
    expect(sanitizeExcelText("+12345")).toBe("'+12345");
    expect(sanitizeExcelText("-danger")).toBe("'-danger");
    expect(sanitizeExcelText("@cmd")).toBe("'@cmd");
    expect(sanitizeExcelText("Normal Text")).toBe("Normal Text");
    expect(sanitizeExcelText("")).toBe("");
    expect(sanitizeExcelText(null)).toBe("");
  });

  it("formats duration accurately", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(undefined)).toBe("—");
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(65)).toBe("1m 5s");
    expect(formatDuration(3600)).toBe("60m 0s");
  });
});

describe("buildClassroomWorkbook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCodeMap).mockResolvedValue(new Map());
    vi.mocked(prisma.lessonActivity.findMany).mockResolvedValue([]);
    vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([]);
  });

  it("generates a workbook with 3 sheets and expected column headers and rows", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Nguyen Van A", email: "a@example.com" } as never,
    ]);
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [{ lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 100 }],
      students: [
        {
          user: { id: "u1", name: "Nguyen Van A", email: "a@example.com", image: null },
          cells: { l1: { score: 90 } },
        },
      ],
      totalStudents: 1,
    });
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 10,
      lessonIds: ["l1"],
      totalStudents: 1,
      byUser: new Map([["u1", { completed: 8, lastLessonId: "l1" }]]),
      byModule: [],
    });
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([
      { userId: "u1", joinedAt: new Date("2026-09-01T10:00:00Z") } as never,
    ]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
      { userId: "u1", lastLessonId: "l1", completedAt: null } as never,
    ]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      { id: "l1", title: "Quiz 1", type: "QUIZ", quiz: { passingScore: 80 } } as never,
    ]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      {
        id: "att-1",
        userId: "u1",
        lessonId: "l1",
        score: 90,
        passed: true,
        startedAt: new Date("2026-09-01T10:05:00Z"),
        createdAt: new Date("2026-09-01T10:20:00Z"),
        durationSeconds: 900,
      } as never,
    ]);

    const wb = await buildClassroomWorkbook("course-1", "class-1", OPTS);
    expect(wb.worksheets.length).toBe(3);
    expect(wb.getWorksheet("Bang-diem")).toBeDefined();
    expect(wb.getWorksheet("Tien-do-hoc-tap")).toBeDefined();
    expect(wb.getWorksheet("Lich-su-kiem-tra")).toBeDefined();

    // Verify Gradebook Sheet
    const gbSheet = wb.getWorksheet("Bang-diem")!;
    expect(gbSheet.getRow(1).values).toContain("Họ và tên");
    expect(gbSheet.getRow(1).values).toContain("Quiz 1 (/100)");
    expect(gbSheet.getRow(2).values).toContain("Nguyen Van A");
    expect(gbSheet.getRow(2).values).toContain(90);

    // Verify Progress Sheet
    const progressSheet = wb.getWorksheet("Tien-do-hoc-tap")!;
    expect(progressSheet.getRow(1).values).toContain("Tiến độ (%)");
    expect(progressSheet.getRow(2).values).toContain("Nguyen Van A");
    expect(progressSheet.getRow(2).values).toContain(80);

    // Verify Quiz Attempts Sheet
    const attemptSheet = wb.getWorksheet("Lich-su-kiem-tra")!;
    expect(attemptSheet.getRow(1).values).toContain("Lần thi");
    expect(attemptSheet.getRow(2).values).toContain("Lần 1");
    expect(attemptSheet.getRow(2).values).toContain("Đạt");
  });

  it("gọi addVideoSheet với memberIds, users và mã HS của lớp", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Nguyen Van A", email: "a@example.com" } as never,
    ]);
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [],
      students: [],
      totalStudents: 0,
    });
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 0,
      lessonIds: [],
      totalStudents: 0,
      byUser: new Map(),
      byModule: [],
    });
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([]);
    vi.mocked(getCodeMap).mockResolvedValue(new Map([["u1", "12B2-07"]]));

    await buildClassroomWorkbook("course-1", "class-1", OPTS);

    expect(addVideoSheet).toHaveBeenCalledTimes(1);
    const call = vi.mocked(addVideoSheet).mock.calls[0];
    expect(call[1].courseId).toBe("course-1");
    expect(call[1].classId).toBe("class-1");
    expect(call[1].memberIds).toEqual(["u1"]);
    expect(call[1].users).toEqual([{ id: "u1", name: "Nguyen Van A", email: "a@example.com" }]);
    expect(call[1].codeByUser).toBeInstanceOf(Map);
    expect(call[1].codeByUser.get("u1")).toBe("12B2-07");
  });

  it("gọi addDiscussionSheet với cùng ngữ cảnh", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Nguyen Van A", email: "a@example.com" } as never,
    ]);
    vi.mocked(buildGradebook).mockResolvedValue({ items: [], students: [], totalStudents: 0 });
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 0,
      lessonIds: [],
      totalStudents: 0,
      byUser: new Map(),
      byModule: [],
    });
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([]);
    vi.mocked(getCodeMap).mockResolvedValue(new Map([["u1", "12B2-07"]]));

    await buildClassroomWorkbook("course-1", "class-1", OPTS);

    expect(addDiscussionSheet).toHaveBeenCalledTimes(1);
    const discussionCall = vi.mocked(addDiscussionSheet).mock.calls[0];
    const videoCall = vi.mocked(addVideoSheet).mock.calls[0];
    expect(discussionCall[1].courseId).toBe(videoCall[1].courseId);
    expect(discussionCall[1].classId).toBe(videoCall[1].classId);
    expect(discussionCall[1].memberIds).toEqual(videoCall[1].memberIds);
    expect(discussionCall[1].users).toEqual(videoCall[1].users);
    expect(discussionCall[1].codeByUser).toBe(videoCall[1].codeByUser);
    expect(discussionCall[1].codeByUser.get("u1")).toBe("12B2-07");
  });

  it("handles empty member roster gracefully", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue([]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([]);
    vi.mocked(buildGradebook).mockResolvedValue({ items: [], students: [], totalStudents: 0 });
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 0,
      lessonIds: [],
      totalStudents: 0,
      byUser: new Map(),
      byModule: [],
    });
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([]);

    const wb = await buildClassroomWorkbook("course-empty", "class-empty", OPTS);
    expect(wb.worksheets.length).toBe(3);
    expect(wb.getWorksheet("Bang-diem")!.rowCount).toBe(1); // header only
    expect(wb.getWorksheet("Tien-do-hoc-tap")!.rowCount).toBe(1);
    expect(wb.getWorksheet("Lich-su-kiem-tra")!.rowCount).toBe(1);
  });

  it("handles multiple attempts for same user and sanitizes formula triggers", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "=DangerUser", email: "danger@example.com" } as never,
    ]);
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [{ lessonId: "l1", assignmentId: null, title: "=DangerQuiz", type: "QUIZ", max: 100 }],
      students: [
        {
          user: { id: "u1", name: "=DangerUser", email: "danger@example.com", image: null },
          cells: { l1: { score: 95 } },
        },
      ],
      totalStudents: 1,
    });
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 10,
      lessonIds: ["l1"],
      totalStudents: 1,
      byUser: new Map([["u1", { completed: 10, lastLessonId: "l1" }]]),
      byModule: [],
    });
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([
      { userId: "u1", joinedAt: new Date("2026-09-01T10:00:00Z") } as never,
    ]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
      { userId: "u1", lastLessonId: "l1", completedAt: new Date("2026-09-02T10:00:00Z") } as never,
    ]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      { id: "l1", title: "=DangerQuiz", type: "QUIZ", quiz: { passingScore: 80 } } as never,
    ]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      {
        id: "att-1",
        userId: "u1",
        lessonId: "l1",
        score: 50,
        passed: false,
        startedAt: new Date("2026-09-01T10:05:00Z"),
        createdAt: new Date("2026-09-01T10:20:00Z"),
        durationSeconds: 900,
      } as never,
      {
        id: "att-2",
        userId: "u1",
        lessonId: "l1",
        score: 95,
        passed: true,
        startedAt: new Date("2026-09-01T11:05:00Z"),
        createdAt: new Date("2026-09-01T11:25:00Z"),
        durationSeconds: 1200,
      } as never,
    ]);

    const wb = await buildClassroomWorkbook("course-1", "class-1", OPTS);
    const gbSheet = wb.getWorksheet("Bang-diem")!;
    // Sanitized with leading quote
    expect(gbSheet.getRow(2).values).toContain("'=DangerUser");

    const attemptSheet = wb.getWorksheet("Lich-su-kiem-tra")!;
    expect(attemptSheet.rowCount).toBe(3); // header + 2 attempts
    expect(attemptSheet.getRow(2).values).toContain("Lần 1");
    expect(attemptSheet.getRow(2).values).toContain("Chưa đạt");
    expect(attemptSheet.getRow(3).values).toContain("Lần 2");
    expect(attemptSheet.getRow(3).values).toContain("Đạt");
  });

  it("computes submittedAt from startedAt + durationSeconds, sanitizes emails, and reports Chua bat dau", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Student 1", email: "+student@example.com" } as never,
    ]);
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [],
      students: [
        {
          user: { id: "u1", name: "Student 1", email: "+student@example.com", image: null },
          cells: {},
        },
      ],
      totalStudents: 1,
    });
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 5,
      lessonIds: [],
      totalStudents: 1,
      byUser: new Map([["u1", { completed: 0, percent: 0 }]]),
      byModule: [],
    });
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([
      { userId: "u1", joinedAt: new Date("2026-09-01T10:00:00Z") } as never,
    ]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
      { userId: "u1", lastLessonId: null, completedAt: null } as never,
    ]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      { id: "l1", title: "Exam Quiz", type: "QUIZ", quiz: { passingScore: 80 } } as never,
    ]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      {
        id: "att-1",
        userId: "u1",
        lessonId: "l1",
        score: 90,
        passed: true,
        startedAt: new Date("2026-09-01T10:00:00Z"),
        createdAt: new Date("2026-09-01T10:00:00Z"), // Exam attempt created at start time
        durationSeconds: 900, // 15 minutes
      } as never,
    ]);

    const wb = await buildClassroomWorkbook("c1", "cls1", OPTS);

    const sheet1 = wb.getWorksheet("Bang-diem")!;
    expect(sheet1.getRow(2).getCell(4).value).toBe("'+student@example.com");

    const sheet2 = wb.getWorksheet("Tien-do-hoc-tap")!;
    const rowS2 = sheet2.getRow(2);
    expect(rowS2.getCell(4).value).toBe("'+student@example.com");
    expect(rowS2.getCell(10).value).toBe("Chưa bắt đầu");

    const sheet3 = wb.getWorksheet("Lich-su-kiem-tra")!;
    const rowS3 = sheet3.getRow(2);
    expect(rowS3.getCell(4).value).toBe("'+student@example.com");
    // Column 7: Bắt đầu lúc
    // Literal Vietnam time (UTC+7) — not formatDateTime(x) vs formatDateTime(x).
    expect(rowS3.getCell(7).value).toBe("01/09/2026 17:00:00");
    // Column 8: Nộp bài lúc (10:00:00Z + 900s = 10:15:00Z)
    expect(rowS3.getCell(8).value).toBe("01/09/2026 17:15:00");
  });
});

describe("D-407 fixes", () => {
  function seed(opts: { attempts?: unknown[]; passingScore?: number | null } = {}) {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Student 1", email: "s1@example.com" } as never,
    ]);
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [
        { lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 100 },
        { lessonId: "a1", assignmentId: "as1", title: "Essay", type: "ASSIGNMENT", max: 10 },
      ],
      students: [
        {
          user: { id: "u1", name: "Student 1", email: "s1@example.com", image: null },
          cells: { l1: { score: 90 }, a1: { score: 7 } },
        },
      ],
      totalStudents: 1,
    } as never);
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 4,
      lessonIds: [],
      totalStudents: 1,
      byUser: new Map([["u1", { completed: 2 }]]),
      byModule: [],
    } as never);
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([
      { userId: "u1", joinedAt: new Date("2026-09-01T20:30:00Z") } as never,
    ]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
      { userId: "u1", lastLessonId: "l1", completedAt: null } as never,
    ]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      {
        id: "l1",
        title: "Quiz 1",
        type: "QUIZ",
        quiz: opts.passingScore === null ? null : { passingScore: opts.passingScore ?? 80 },
      } as never,
    ]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue((opts.attempts ?? []) as never);
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCodeMap).mockResolvedValue(new Map());
  });

  it("dates are Vietnam time: 20:30Z on 1 Sep is 03:30 on 2 Sep (not the server's UTC)", async () => {
    seed();
    const wb = await buildClassroomWorkbook("c1", "cls1", OPTS);
    expect(wb.getWorksheet("Tien-do-hoc-tap")!.getRow(2).getCell(5).value).toBe("02/09/2026 03:30");
  });

  it("orders attempts by createdAt — a legacy attempt (null startedAt) is not pushed last", async () => {
    seed();
    await buildClassroomWorkbook("c1", "cls1", OPTS);
    const arg = vi.mocked(prisma.quizAttempt.findMany).mock.calls[0][0] as {
      orderBy: Record<string, string>[];
    };
    expect(arg.orderBy).toEqual([{ userId: "asc" }, { lessonId: "asc" }, { createdAt: "asc" }]);
  });

  it("legacy attempt: no start ⇒ '—', submit time = createdAt", async () => {
    seed({
      attempts: [
        {
          id: "old",
          userId: "u1",
          lessonId: "l1",
          score: 60,
          passed: false,
          startedAt: null,
          createdAt: new Date("2026-09-01T01:00:00Z"),
          durationSeconds: 45,
        },
      ],
    });
    const wb = await buildClassroomWorkbook("c1", "cls1", OPTS);
    const row = wb.getWorksheet("Lich-su-kiem-tra")!.getRow(2);
    expect(row.getCell(6).value).toBe("Lần 1");
    expect(row.getCell(7).value).toBe("—");
    expect(row.getCell(8).value).toBe("01/09/2026 08:00:00");
    expect(row.getCell(9).value).toBe("45s");
  });

  it("average is a NUMBER in a bold cell (sortable), averaged on % of each item's max", async () => {
    seed();
    const wb = await buildClassroomWorkbook("c1", "cls1", OPTS);
    const sheet = wb.getWorksheet("Bang-diem")!;
    // STT, Mã HS, name, email, Quiz 1, Essay, average ⇒ column 7. (90% + 70%) / 2 = 80.
    expect(sheet.getRow(1).getCell(7).value).toBe("Điểm trung bình (%)");
    expect(sheet.getRow(2).getCell(7).value).toBe(80);
    expect(sheet.getRow(2).getCell(7).font?.bold).toBe(true);
  });

  it("falls back to the schema default passing score (70) when the quiz row is missing", async () => {
    seed({
      passingScore: null,
      attempts: [
        {
          id: "a",
          userId: "u1",
          lessonId: "l1",
          score: 75,
          passed: null,
          startedAt: null,
          createdAt: new Date("2026-09-01T01:00:00Z"),
          durationSeconds: null,
        },
      ],
    });
    const wb = await buildClassroomWorkbook("c1", "cls1", OPTS);
    expect(wb.getWorksheet("Lich-su-kiem-tra")!.getRow(2).getCell(11).value).toBe("Đạt");
  });

  it("English teacher ⇒ English sheet names, headers and statuses", async () => {
    seed({
      attempts: [
        {
          id: "a",
          userId: "u1",
          lessonId: "l1",
          score: 90,
          passed: true,
          startedAt: new Date("2026-09-01T01:00:00Z"),
          createdAt: new Date("2026-09-01T01:00:00Z"),
          durationSeconds: 60,
        },
      ],
    });
    const wb = await buildClassroomWorkbook("c1", "cls1", {
      t: createTranslator("en"),
      creator: "Nhà Nhỏ",
    });
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Gradebook", "Progress", "Quiz-attempts"]);
    expect(wb.getWorksheet("Gradebook")!.getRow(1).getCell(3).value).toBe("Full name");
    expect(wb.getWorksheet("Progress")!.getRow(2).getCell(10).value).toBe("In progress");
    const att = wb.getWorksheet("Quiz-attempts")!.getRow(2);
    expect(att.getCell(6).value).toBe("Attempt 1");
    expect(att.getCell(11).value).toBe("Passed");
  });

  it("workbook author is the brand passed in, not a hardcoded name", async () => {
    seed();
    const wb = await buildClassroomWorkbook("c1", "cls1", { ...OPTS, creator: "Brand X" });
    expect(wb.creator).toBe("Brand X");
  });

  it("sanitizes a formula-looking item title in the header row", async () => {
    seed();
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [
        { lessonId: "l1", assignmentId: null, title: "=HYPERLINK()", type: "QUIZ", max: 100 },
      ],
      students: [],
      totalStudents: 0,
    } as never);
    const wb = await buildClassroomWorkbook("c1", "cls1", OPTS);
    expect(wb.getWorksheet("Bang-diem")!.getRow(1).getCell(5).value).toBe("'=HYPERLINK() (/100)");
  });
});

describe("Mã HS column", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCodeMap).mockResolvedValue(new Map());
    vi.mocked(getClassMemberIds).mockResolvedValue([]);
    vi.mocked(buildGradebook).mockResolvedValue({ items: [], students: [], totalStudents: 0 });
    vi.mocked(prisma.user.findMany).mockResolvedValue([]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([]);
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([]);
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 0,
      lessonIds: [],
      totalStudents: 0,
      byUser: new Map(),
      byModule: [],
    });
  });

  it("adds a Mã HS column after STT in all three sheets", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    vi.mocked(getCodeMap).mockResolvedValue(new Map([["u1", "12B2-07"]]));
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Nguyen Van A", email: "a@example.com" } as never,
    ]);
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [{ lessonId: "l1", assignmentId: null, title: "Quiz 1", type: "QUIZ", max: 100 }],
      students: [
        {
          user: { id: "u1", name: "Nguyen Van A", email: "a@example.com", image: null },
          cells: { l1: { score: 90 } },
        },
      ],
      totalStudents: 1,
    } as never);
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 10,
      lessonIds: ["l1"],
      totalStudents: 1,
      byUser: new Map([["u1", { completed: 8, lastLessonId: "l1" }]]),
      byModule: [],
    } as never);
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([
      { userId: "u1", joinedAt: new Date("2026-09-01T10:00:00Z") } as never,
    ]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
      { userId: "u1", lastLessonId: "l1", completedAt: null } as never,
    ]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([
      { id: "l1", title: "Quiz 1", type: "QUIZ", quiz: { passingScore: 80 } } as never,
    ]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([
      {
        id: "att-1",
        userId: "u1",
        lessonId: "l1",
        score: 90,
        passed: true,
        startedAt: new Date("2026-09-01T10:05:00Z"),
        createdAt: new Date("2026-09-01T10:20:00Z"),
        durationSeconds: 900,
      } as never,
    ]);

    const wb = await buildClassroomWorkbook("course-1", "class-1", OPTS);

    for (const name of ["Bang-diem", "Tien-do-hoc-tap", "Lich-su-kiem-tra"]) {
      const sheet = wb.getWorksheet(name)!;
      expect(sheet.getRow(1).getCell(2).value).toBe("Mã HS");
      expect(sheet.getRow(2).getCell(2).value).toBe("12B2-07");
    }

    // Gradebook: STT, Mã HS, name, email, Quiz 1 ⇒ the average is still the last column.
    const gbSheet = wb.getWorksheet("Bang-diem")!;
    expect(gbSheet.getRow(1).getCell(6).value).toBe("Điểm trung bình (%)");
    expect(gbSheet.getRow(2).getCell(6).value).toBe(90);
  });

  it("leaves Mã HS empty for a student without a code and blocks formula injection", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2"]);
    vi.mocked(getCodeMap).mockResolvedValue(new Map([["u1", "=1+1"]]));
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Student 1", email: "s1@example.com" },
      { id: "u2", name: "Student 2", email: "s2@example.com" },
    ] as never);
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [],
      students: [
        {
          user: { id: "u1", name: "Student 1", email: "s1@example.com", image: null },
          cells: {},
        },
        {
          user: { id: "u2", name: "Student 2", email: "s2@example.com", image: null },
          cells: {},
        },
      ],
      totalStudents: 2,
    } as never);

    const wb = await buildClassroomWorkbook("c1", "cls1", OPTS);
    const gbSheet = wb.getWorksheet("Bang-diem")!;
    // '=1+1' stays inert: the leading quote keeps it harmless in a re-saved CSV.
    expect(gbSheet.getRow(2).getCell(2).value).toBe("'=1+1");
    // A student without a code gets an empty cell, not a missing column.
    expect(gbSheet.getRow(3).getCell(2).value).toBe("");
  });

  it("fetches codes for the exported class", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    await buildClassroomWorkbook("course-1", "class-42", OPTS);
    expect(getCodeMap).toHaveBeenCalledWith("class-42", ["u1"]);
  });
});

describe("sanitizeExcelText — OWASP triggers, no data rewrite", () => {
  it("also neutralises tab and carriage return", () => {
    expect(sanitizeExcelText("\t=1+1")).toBe("'\t=1+1");
    expect(sanitizeExcelText("\r=1+1")).toBe("'\r=1+1");
  });

  it("keeps surrounding whitespace (no trim)", () => {
    expect(sanitizeExcelText("  Nguyễn Văn A ")).toBe("  Nguyễn Văn A ");
  });
});

describe("file-name helpers", () => {
  it("slugifyFilePart strips Vietnamese diacritics and đ", () => {
    expect(slugifyFilePart("Lớp Toán 10A / Đợt 1", "lop")).toBe("lop-toan-10a-dot-1");
  });

  it("slugifyFilePart falls back when nothing survives", () => {
    expect(slugifyFilePart("   ", "lop")).toBe("lop");
    expect(slugifyFilePart(null, "lop")).toBe("lop");
  });

  it("slugifyFilePart caps the length at 60 without a trailing dash", () => {
    const out = slugifyFilePart(`${"a".repeat(59)} b`, "x");
    expect(out.length).toBeLessThanOrEqual(60);
    expect(out.endsWith("-")).toBe(false);
  });

  it("formatDateStamp is the Vietnam calendar day", () => {
    expect(formatDateStamp(new Date("2026-09-27T18:00:00Z"))).toBe("20260928");
  });

  it("formatDateTime returns '—' for invalid input and accepts ISO strings", () => {
    expect(formatDateTime("not-a-date")).toBe("—");
    expect(formatDateTime("2026-09-01T10:00:00Z")).toBe("01/09/2026 17:00");
  });
});

describe("chọn trang tính (spec 2026-11-24 §7)", () => {
  const K = (key: string) => OPTS.t(`teach.gradebook.excel.${key}`);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Nguyen Van A", email: "a@example.com" } as never,
    ]);
    vi.mocked(buildGradebook).mockResolvedValue({ items: [], students: [], totalStudents: 0 });
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 0,
      lessonIds: [],
      totalStudents: 0,
      byUser: new Map(),
      byModule: [],
    });
    vi.mocked(prisma.classMembership.findMany).mockResolvedValue([]);
    vi.mocked(prisma.enrollment.findMany).mockResolvedValue([]);
    vi.mocked(prisma.lesson.findMany).mockResolvedValue([]);
    vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([]);
    vi.mocked(getCodeMap).mockResolvedValue(new Map());
    // The research sheet builders are mocked in this file: let them add a
    // worksheet so the ORDER of `wb.worksheets` is observable.
    vi.mocked(addVideoSheet).mockImplementation(async (wb, ctx) => {
      wb.addWorksheet(ctx.k("sheetVideo"));
    });
    vi.mocked(addDiscussionSheet).mockImplementation(async (wb, ctx) => {
      wb.addWorksheet(ctx.k("sheetDiscussion"));
    });
    vi.mocked(addResearchExportSheets).mockResolvedValue(undefined);
  });

  it("không truyền sheets ⇒ đúng 5 sheet, đúng tên và thứ tự như trước", async () => {
    const wb = await buildClassroomWorkbook("course-1", "class-1", OPTS);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      K("sheetGradebook"),
      K("sheetProgress"),
      K("sheetAttempts"),
      K("sheetVideo"),
      K("sheetDiscussion"),
    ]);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Bang-diem",
      "Tien-do-hoc-tap",
      "Lich-su-kiem-tra",
      "Xem-video",
      "Thao-luan-co-o",
    ]);
    expect(addResearchExportSheets).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ courseId: "course-1", classId: "class-1" }),
      ["gradebook", "progress", "attempts", "video", "discussion"],
    );
  });

  it('sheets=["video"] ⇒ chỉ 1 sheet', async () => {
    const wb = await buildClassroomWorkbook("course-1", "class-1", {
      ...OPTS,
      sheets: ["video"],
    });
    expect(wb.worksheets.map((w) => w.name)).toEqual([K("sheetVideo")]);
    expect(addDiscussionSheet).not.toHaveBeenCalled();
  });

  it('sheets=["gradebook","attempts"] ⇒ 2 sheet đúng thứ tự', async () => {
    const wb = await buildClassroomWorkbook("course-1", "class-1", {
      ...OPTS,
      sheets: ["gradebook", "attempts"],
    });
    expect(wb.worksheets.map((w) => w.name)).toEqual([K("sheetGradebook"), K("sheetAttempts")]);
    expect(addVideoSheet).not.toHaveBeenCalled();
    expect(addDiscussionSheet).not.toHaveBeenCalled();
  });

  describe("5 cột thời gian hoàn thành (D-473)", () => {
    beforeEach(() => {
      vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
      vi.mocked(prisma.user.findMany).mockResolvedValue([
        { id: "u1", name: "Nguyen Van A", email: "a@example.com" } as never,
      ]);
      vi.mocked(buildGradebook).mockResolvedValue({
        items: [],
        students: [
          {
            user: { id: "u1", name: "Nguyen Van A", email: "a@example.com", image: null },
            cells: {},
          },
        ],
        totalStudents: 1,
      });
      vi.mocked(getCourseProgress).mockResolvedValue({
        totalLessons: 2,
        lessonIds: ["l1", "l2"],
        totalStudents: 1,
        byUser: new Map([["u1", { completed: 2, lastLessonId: "l2" }]]),
        byModule: [],
      });
      vi.mocked(prisma.classMembership.findMany).mockResolvedValue([
        { userId: "u1", joinedAt: new Date("2026-09-01T10:00:00Z") } as never,
      ]);
      vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
        {
          userId: "u1",
          lastLessonId: "l2",
          completedAt: new Date("2026-09-02T10:00:00Z"),
        } as never,
      ]);
      vi.mocked(prisma.lesson.findMany).mockResolvedValue([
        {
          id: "l1",
          title: "Lesson 1",
          type: "READING",
          moduleId: "m1",
          optional: false,
          quiz: null,
        } as never,
        {
          id: "l2",
          title: "Final Test",
          type: "QUIZ",
          moduleId: "m_final",
          optional: false,
          quiz: { passingScore: 80, required: true },
        } as never,
      ]);
      vi.mocked(prisma.quizAttempt.findMany).mockResolvedValue([]);
    });

    it("tiêu đề sheet có đủ 5 cột mới đúng thứ tự; 'Không tách' ⇒ cột 11 là colStudyMinutesAll", async () => {
      vi.mocked(prisma.lessonActivity.findMany).mockResolvedValue([]);
      vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([]);

      const wb = await buildClassroomWorkbook("course-1", "class-1", {
        ...OPTS,
        sheets: ["progress"],
        finalTestModuleId: null,
      });
      const sheet = wb.getWorksheet("Tien-do-hoc-tap")!;
      const headerRow = sheet.getRow(1).values as string[];

      // Columns 1..10 were existing, 11..15 are new:
      // 10: colStatus
      // 11: colStudyMinutesAll ("Số phút học")
      // 12: colStudyStartedAt ("Bắt đầu học lúc")
      // 13: colStudyFinishedAt ("Xong phần học lúc")
      // 14: colStudySpanHours ("Thời gian hoàn thành (giờ)")
      // 15: colFinalTestMinutes ("Số phút kiểm tra tổng kết")
      expect(headerRow[10]).toBe("Trạng thái hoàn thành");
      expect(headerRow[11]).toBe("Số phút học");
      expect(headerRow[12]).toBe("Bắt đầu học lúc");
      expect(headerRow[13]).toBe("Xong phần học lúc");
      expect(headerRow[14]).toBe("Thời gian hoàn thành (giờ)");
      expect(headerRow[15]).toBe("Số phút kiểm tra tổng kết");
    });

    it("có finalTestModuleId ⇒ cột 11 là colStudyMinutes; giá trị cột 11 & 15 đúng dữ liệu", async () => {
      vi.mocked(prisma.lessonActivity.findMany).mockResolvedValue([
        {
          userId: "u1",
          lessonId: "l1",
          firstOpenedAt: new Date("2026-09-01T08:00:00Z"),
          activeSeconds: 120,
        } as never,
        {
          userId: "u1",
          lessonId: "l2",
          firstOpenedAt: new Date("2026-09-01T09:00:00Z"),
          activeSeconds: 240,
        } as never,
      ]);
      vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
        {
          userId: "u1",
          lessonId: "l1",
          status: "COMPLETED",
          completedAt: new Date("2026-09-01T08:30:00Z"),
          createdAt: new Date("2026-09-01T08:00:00Z"),
        } as never,
      ]);

      const wb = await buildClassroomWorkbook("course-1", "class-1", {
        ...OPTS,
        sheets: ["progress"],
        finalTestModuleId: "m_final",
      });
      const sheet = wb.getWorksheet("Tien-do-hoc-tap")!;
      const headerRow = sheet.getRow(1).values as string[];
      expect(headerRow[11]).toBe("Số phút học (không tính kiểm tra tổng kết)");

      const dataRow = sheet.getRow(2).values as unknown[];
      // l1 is in H (120s = 2 min)
      expect(dataRow[11]).toBe(2);
      // col 12: started at 01/09/2026 15:00 (UTC 8:00 + 7h = 15:00)
      expect(dataRow[12]).toBe(formatDateTime(new Date("2026-09-01T08:00:00Z")));
      // col 13: finished at (l1 completedAt 08:30 UTC = 15:30 VN, H* only has l1 since l2 is in T)
      expect(dataRow[13]).toBe(formatDateTime(new Date("2026-09-01T08:30:00Z")));
      // col 14: 0.5 hour
      expect(dataRow[14]).toBe(0.5);
      // col 15: l2 is in T (240s = 4 min)
      expect(dataRow[15]).toBe(4);
    });

    it("em không có dữ liệu ⇒ 5 ô là ''", async () => {
      vi.mocked(prisma.lessonActivity.findMany).mockResolvedValue([]);
      vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([]);

      const wb = await buildClassroomWorkbook("course-1", "class-1", {
        ...OPTS,
        sheets: ["progress"],
        finalTestModuleId: "m_final",
      });
      const sheet = wb.getWorksheet("Tien-do-hoc-tap")!;
      const dataRow = sheet.getRow(2).values as unknown[];
      expect(dataRow[11]).toBe("");
      expect(dataRow[12]).toBe("");
      expect(dataRow[13]).toBe("");
      expect(dataRow[14]).toBe("");
      expect(dataRow[15]).toBe("");
    });

    it("không chọn progress ⇒ lessonActivity.findMany và lessonProgress.findMany không được gọi", async () => {
      await buildClassroomWorkbook("course-1", "class-1", {
        ...OPTS,
        sheets: ["gradebook"],
      });
      expect(prisma.lessonActivity.findMany).not.toHaveBeenCalled();
      expect(prisma.lessonProgress.findMany).not.toHaveBeenCalled();
    });

    it("bài QUIZ có quiz.required: false mà học sinh chưa làm, mọi bài bắt buộc khác đã COMPLETED ⇒ ô 'Xong phần học lúc' (cột 13) có giá trị, không rỗng (M4)", async () => {
      vi.mocked(prisma.lesson.findMany).mockResolvedValue([
        {
          id: "l1",
          title: "Lesson 1",
          type: "READING",
          moduleId: "m1",
          optional: false,
          quiz: null,
        } as never,
        {
          id: "l_quiz_opt",
          title: "Optional Quiz",
          type: "QUIZ",
          moduleId: "m1",
          optional: false,
          quiz: { passingScore: 80, required: false },
        } as never,
      ]);
      vi.mocked(prisma.lessonActivity.findMany).mockResolvedValue([
        {
          userId: "u1",
          lessonId: "l1",
          firstOpenedAt: new Date("2026-09-01T08:00:00Z"),
          activeSeconds: 120,
        } as never,
      ]);
      vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([
        {
          userId: "u1",
          lessonId: "l1",
          status: "COMPLETED",
          completedAt: new Date("2026-09-01T08:30:00Z"),
          createdAt: new Date("2026-09-01T08:00:00Z"),
        } as never,
      ]);

      const wb = await buildClassroomWorkbook("course-1", "class-1", {
        ...OPTS,
        sheets: ["progress"],
        finalTestModuleId: null,
      });
      const sheet = wb.getWorksheet("Tien-do-hoc-tap")!;
      const dataRow = sheet.getRow(2).values as unknown[];
      expect(dataRow[13]).not.toBe("");
      expect(dataRow[13]).toBe(formatDateTime(new Date("2026-09-01T08:30:00Z")));
    });

    it("gom theo từng học sinh: fixture 2 em A 600s, B 1200s trên cùng bài H ⇒ cột 11 dòng A = 10, B = 20", async () => {
      vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2"]);
      vi.mocked(prisma.user.findMany).mockResolvedValue([
        { id: "u1", name: "An", email: "an@example.com" },
        { id: "u2", name: "Binh", email: "binh@example.com" },
      ]);
      vi.mocked(prisma.classMembership.findMany).mockResolvedValue([
        { userId: "u1", joinedAt: new Date("2026-09-01T08:00:00Z") } as never,
        { userId: "u2", joinedAt: new Date("2026-09-01T08:00:00Z") } as never,
      ]);
      vi.mocked(prisma.enrollment.findMany).mockResolvedValue([
        { userId: "u1", lastLessonId: "l1", completedAt: null } as never,
        { userId: "u2", lastLessonId: "l1", completedAt: null } as never,
      ]);
      vi.mocked(getCodeMap).mockResolvedValue(
        new Map([
          ["u1", "12B2-01"],
          ["u2", "12B2-02"],
        ]),
      );
      vi.mocked(prisma.lesson.findMany).mockResolvedValue([
        {
          id: "l1",
          title: "Lesson 1",
          type: "READING",
          moduleId: "m1",
          optional: false,
          quiz: null,
        } as never,
      ]);
      vi.mocked(prisma.lessonActivity.findMany).mockResolvedValue([
        {
          userId: "u1",
          lessonId: "l1",
          firstOpenedAt: new Date("2026-09-01T08:00:00Z"),
          activeSeconds: 600,
        } as never,
        {
          userId: "u2",
          lessonId: "l1",
          firstOpenedAt: new Date("2026-09-01T08:00:00Z"),
          activeSeconds: 1200,
        } as never,
      ]);
      vi.mocked(prisma.lessonProgress.findMany).mockResolvedValue([]);

      const wb = await buildClassroomWorkbook("course-1", "class-1", {
        ...OPTS,
        sheets: ["progress"],
        finalTestModuleId: null,
      });

      expect(prisma.lessonActivity.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: { in: ["u1", "u2"] },
          }),
        }),
      );

      const sheet = wb.getWorksheet("Tien-do-hoc-tap")!;
      const rowA = sheet.getRow(2).values as unknown[];
      const rowB = sheet.getRow(3).values as unknown[];
      expect(rowA[11]).toBe(10);
      expect(rowB[11]).toBe(20);
    });
  });
});
