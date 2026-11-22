import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = {
  user: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
  },
  course: {
    findUnique: vi.fn(),
  },
  $transaction: vi.fn(),
  $disconnect: vi.fn(),
};

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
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

  it("ghi danh hai lần ⇒ một membership", async () => {
    process.env.STUDENT_EMAIL = "student@example.com";

    const adminUser = { id: "admin-1", email: "admin@example.com" };
    const studentUser = { id: "student-1", email: "student@example.com" };
    const existingCourse = {
      id: "course-qa",
      openClassId: "class-open-1",
      modules: [{ id: "m-1", lessons: [{ id: "l-1" }, { id: "l-2" }] }],
    };

    prismaMock.user.findFirst.mockResolvedValue(adminUser);
    prismaMock.user.findUnique.mockResolvedValue(studentUser);
    prismaMock.course.findUnique.mockResolvedValue(existingCourse);

    const memberships: Array<{
      classId: string;
      userId: string;
      courseId: string;
      ownerId: string;
    }> = [];

    const txMock = {
      enrollment: {
        upsert: vi.fn().mockResolvedValue({ id: "enroll-1" }),
      },
      classMembership: {
        findFirst: vi
          .fn()
          .mockImplementation(
            async ({ where }: { where: { classId: string; userId: string; leftAt: null } }) => {
              return (
                memberships.find((m) => m.classId === where.classId && m.userId === where.userId) ??
                null
              );
            },
          ),
        create: vi
          .fn()
          .mockImplementation(
            async ({
              data,
            }: {
              data: { classId: string; userId: string; courseId: string; ownerId: string };
            }) => {
              memberships.push(data);
              return { id: "mem-1", ...data };
            },
          ),
      },
      module: {
        create: vi.fn(),
      },
      lesson: {
        create: vi.fn(),
      },
    };

    prismaMock.$transaction.mockImplementation(
      async (callback: (tx: typeof txMock) => Promise<unknown>) => {
        return callback(txMock);
      },
    );

    // Lần 1: chưa có membership -> tạo mới 1 membership
    const res1 = await seed(false);
    expect(res1.playerPath).not.toContain("share=");
    expect(txMock.classMembership.create).toHaveBeenCalledTimes(1);
    expect(memberships).toHaveLength(1);

    // Lần 2: chạy lại trên cùng dữ liệu -> không tạo thêm membership
    const res2 = await seed(false);
    expect(res2.playerPath).not.toContain("share=");
    expect(txMock.classMembership.create).toHaveBeenCalledTimes(1); // Vẫn chỉ là 1 lần
    expect(memberships).toHaveLength(1);
  });
});
