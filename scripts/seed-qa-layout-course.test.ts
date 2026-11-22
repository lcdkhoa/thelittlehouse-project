import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = {
  user: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
  },
  course: {
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  module: {
    create: vi.fn(),
  },
  lesson: {
    create: vi.fn(),
  },
  enrollment: {
    upsert: vi.fn(),
  },
  classMembership: {
    create: vi.fn(),
  },
  $disconnect: vi.fn(),
};

const getOrCreateOpenClass = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/class-service", () => ({
  getOrCreateOpenClass: (...args: unknown[]) => getOrCreateOpenClass(...args),
}));
vi.mock("@/utils/lesson-content", () => ({ writeLessonContent: vi.fn() }));

const { buildQaLessonDoc, playerPathFor, QA_COURSE_SLUG, QA_PARAGRAPH_COUNT, seed } =
  await import("./seed-qa-layout-course");

describe("buildQaLessonDoc", () => {
  it("dựng doc ProseMirror hợp lệ với đủ số đoạn", () => {
    const doc = buildQaLessonDoc();
    expect(doc.type).toBe("doc");
    // 1 heading + 1 đoạn mở đầu + N đoạn thân.
    expect(doc.content).toHaveLength(QA_PARAGRAPH_COUNT + 2);
  });

  it("KHÔNG chứa ảnh — đây là điều kiện để cổng đo không flaky", () => {
    const json = JSON.stringify(buildQaLessonDoc());
    expect(json).not.toContain("contentImage");
    expect(json).not.toContain("videoEmbed");
  });

  it("sinh TẤT ĐỊNH — hai lần gọi cho ra y hệt nhau", () => {
    expect(JSON.stringify(buildQaLessonDoc())).toBe(JSON.stringify(buildQaLessonDoc()));
  });

  it("đủ dài để vượt khung đọc", () => {
    expect(QA_PARAGRAPH_COUNT).toBeGreaterThanOrEqual(20);
  });
});

describe("playerPathFor", () => {
  it("in URL không có share=", () => {
    const withLesson = playerPathFor(QA_COURSE_SLUG, "lesson-1");
    expect(withLesson).not.toContain("share=");
    expect(withLesson).toBe("/courses/qa-layout/learn?lesson=lesson-1");

    const withoutLesson = playerPathFor(QA_COURSE_SLUG);
    expect(withoutLesson).not.toContain("share=");
    expect(withoutLesson).toBe("/courses/qa-layout/learn");
  });
});

describe("seed", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.STUDENT_EMAIL;
  });

  it("thiếu STUDENT_EMAIL ⇒ ném", async () => {
    await expect(seed(false)).rejects.toThrow(/STUDENT_EMAIL/);
  });

  it("STUDENT_EMAIL là tài khoản giáo viên ⇒ ném, không ghi danh", async () => {
    process.env.STUDENT_EMAIL = "teacher@example.com";
    const adminUser = { id: "admin-1", email: "admin@example.com" };
    const teacherUser = { id: "teacher-1", email: "teacher@example.com", role: "teacher" };

    prismaMock.user.findFirst.mockResolvedValue(adminUser);
    prismaMock.user.findUnique.mockResolvedValue(teacherUser);

    await expect(seed(false)).rejects.toThrow(/không phải học sinh|giáo viên|assertLearner/i);
    expect(prismaMock.enrollment.upsert).not.toHaveBeenCalled();
  });

  it("ghi danh đúng đường thật: enrollment upsert với open class id, classMembership.create KHÔNG bao giờ được gọi", async () => {
    process.env.STUDENT_EMAIL = "student@example.com";

    const adminUser = { id: "admin-1", email: "admin@example.com" };
    const studentUser = { id: "student-1", email: "student@example.com", role: "student" };
    const existingCourse = {
      id: "course-qa",
      openClassId: "class-open-qa-1",
      modules: [{ id: "m-1", lessons: [{ id: "l-1" }, { id: "l-2" }] }],
    };

    prismaMock.user.findFirst.mockResolvedValue(adminUser);
    prismaMock.user.findUnique.mockResolvedValue(studentUser);
    prismaMock.course.findUnique.mockResolvedValue(existingCourse);
    prismaMock.course.update.mockResolvedValue({ id: "course-qa" });
    getOrCreateOpenClass.mockResolvedValue("class-open-qa-1");
    prismaMock.enrollment.upsert.mockResolvedValue({ id: "enroll-1" });

    // Lần 1: ghi danh học sinh
    const res1 = await seed(false);
    expect(res1.playerPath).toBe("/courses/qa-layout/learn?lesson=l-1");
    expect(prismaMock.course.update).toHaveBeenCalledWith({
      where: { id: "course-qa" },
      data: { shareToken: null },
    });
    expect(getOrCreateOpenClass).toHaveBeenCalledWith("course-qa");
    expect(prismaMock.enrollment.upsert).toHaveBeenCalledWith({
      where: { userId_courseId: { userId: "student-1", courseId: "course-qa" } },
      update: {},
      create: expect.objectContaining({
        userId: "student-1",
        courseId: "course-qa",
        classId: "class-open-qa-1",
      }),
    });
    // Khẳng định không bao giờ tạo ClassMembership khi ghi danh lớp OPEN
    expect(prismaMock.classMembership.create).not.toHaveBeenCalled();

    // Lần 2 (idempotent): chạy lại trên cùng dữ liệu
    const res2 = await seed(false);
    expect(res2.playerPath).toBe("/courses/qa-layout/learn?lesson=l-1");
    expect(prismaMock.enrollment.upsert).toHaveBeenCalledTimes(2);
    expect(prismaMock.classMembership.create).not.toHaveBeenCalled();
  });
});
