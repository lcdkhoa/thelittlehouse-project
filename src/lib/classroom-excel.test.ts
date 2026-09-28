import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  buildClassroomWorkbook,
  sanitizeExcelText,
  formatDuration,
  formatDateTime,
} from "./classroom-excel";
import { buildGradebook } from "./gradebook";
import { getCourseProgress } from "./course-progress";
import { getClassMemberIds } from "./class-roster";
import { prisma } from "./prisma";

vi.mock("./gradebook", () => ({ buildGradebook: vi.fn() }));
vi.mock("./course-progress", () => ({ getCourseProgress: vi.fn() }));
vi.mock("./class-roster", () => ({ getClassMemberIds: vi.fn() }));
vi.mock("./prisma", () => ({
  prisma: {
    user: { findMany: vi.fn() },
    classMembership: { findMany: vi.fn() },
    enrollment: { findMany: vi.fn() },
    lesson: { findMany: vi.fn() },
    quizAttempt: { findMany: vi.fn() },
  },
}));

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

    const wb = await buildClassroomWorkbook("course-1", "class-1");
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

    const wb = await buildClassroomWorkbook("course-empty", "class-empty");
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

    const wb = await buildClassroomWorkbook("course-1", "class-1");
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

    const wb = await buildClassroomWorkbook("c1", "cls1");

    const sheet1 = wb.getWorksheet("Bang-diem")!;
    expect(sheet1.getRow(2).getCell(3).value).toBe("'+student@example.com");

    const sheet2 = wb.getWorksheet("Tien-do-hoc-tap")!;
    const rowS2 = sheet2.getRow(2);
    expect(rowS2.getCell(3).value).toBe("'+student@example.com");
    expect(rowS2.getCell(9).value).toBe("Chưa bắt đầu");

    const sheet3 = wb.getWorksheet("Lich-su-kiem-tra")!;
    const rowS3 = sheet3.getRow(2);
    expect(rowS3.getCell(3).value).toBe("'+student@example.com");
    // Column 6: Bắt đầu lúc
    expect(rowS3.getCell(6).value).toBe(formatDateTime(new Date("2026-09-01T10:00:00Z"), true));
    // Column 7: Nộp bài lúc (10:00:00Z + 900s = 10:15:00Z)
    expect(rowS3.getCell(7).value).toBe(formatDateTime(new Date("2026-09-01T10:15:00Z"), true));
  });
});
