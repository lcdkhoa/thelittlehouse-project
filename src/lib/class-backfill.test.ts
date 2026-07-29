import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./class-service", () => ({ getOrCreateOpenClass: vi.fn() }));

import { backfillCourseClasses, backfillCourseCompletedAt } from "./class-backfill";
import { getOrCreateOpenClass } from "./class-service";

const mockedOpen = vi.mocked(getOrCreateOpenClass);

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedOpen.mockResolvedValue("cls-open");
  // Chưa có lớp MANAGED nào (khóa chưa từng backfill) — mặc định cho phần lớn test.
  prismaMock.class.findFirst.mockResolvedValue(null);
  prismaMock.classMembership.findMany.mockResolvedValue([]);
});

describe("backfillCourseClasses", () => {
  it("đưa ghi danh hiện có vào lớp MANAGED, KHÔNG vào lớp OPEN", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01") },
      { id: "e2", userId: "s2", enrolledAt: new Date("2026-02-01") },
    ]);
    prismaMock.class.create.mockResolvedValue({ id: "cls-managed" });

    const result = await backfillCourseClasses("c1");

    expect(prismaMock.class.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ kind: "MANAGED" }) }),
    );
    expect(result.managedClassId).toBe("cls-managed");
    expect(result.movedEnrollments).toBe(2);
    // KHÔNG được gán vào lớp OPEN
    expect(prismaMock.enrollment.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ classId: "cls-open" }) }),
    );
  });

  it("đặt classJoinedAt = enrolledAt của chính ghi danh đó", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01T00:00:00Z") },
    ]);
    prismaMock.class.create.mockResolvedValue({ id: "cls-managed" });

    await backfillCourseClasses("c1");

    expect(prismaMock.enrollment.update).toHaveBeenCalledWith({
      where: { id: "e1" },
      data: { classId: "cls-managed", classJoinedAt: new Date("2026-01-01T00:00:00Z") },
    });
  });

  it("sinh một ClassMembership cho mỗi ghi danh, mang snapshot ownerId", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01") },
    ]);
    prismaMock.class.create.mockResolvedValue({ id: "cls-managed" });

    await backfillCourseClasses("c1");

    expect(prismaMock.classMembership.createMany).toHaveBeenCalledWith({
      data: [
        {
          classId: "cls-managed",
          courseId: "c1",
          ownerId: "u-owner",
          userId: "s1",
          joinedAt: new Date("2026-01-01"),
        },
      ],
    });
  });

  it("khóa không có ghi danh nào thì chỉ tạo lớp OPEN, không tạo lớp MANAGED", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([]);

    const result = await backfillCourseClasses("c1");

    expect(result.managedClassId).toBeNull();
    expect(result.movedEnrollments).toBe(0);
    expect(prismaMock.class.create).not.toHaveBeenCalled();
  });

  it("khóa không có chủ (ownerId null) vẫn backfill được, ownerId snapshot là null", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: null });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01") },
    ]);
    prismaMock.class.create.mockResolvedValue({ id: "cls-managed" });

    await backfillCourseClasses("c1");

    expect(prismaMock.classMembership.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ ownerId: null })],
    });
  });

  it("chạy lại lần hai là no-op (idempotent) vì chỉ lấy ghi danh chưa có classId", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([]); // đã gán hết ở lần chạy trước

    const result = await backfillCourseClasses("c1");

    expect(result.movedEnrollments).toBe(0);
    expect(prismaMock.class.create).not.toHaveBeenCalled();
    // lớp OPEN vẫn được đảm bảo tồn tại
    expect(mockedOpen).toHaveBeenCalledWith("c1");
  });

  it("dùng lại lớp MANAGED đã có thay vì tạo 'Lớp mặc định' thứ hai", async () => {
    // Kịch bản thật: có người ghi danh SAU lần backfill đầu, rồi chạy lại script.
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.class.findFirst.mockResolvedValue({ id: "cls-managed-cu" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e9", userId: "s9", enrolledAt: new Date("2026-03-01") },
    ]);

    const result = await backfillCourseClasses("c1");

    expect(prismaMock.class.create).not.toHaveBeenCalled();
    expect(result.managedClassId).toBe("cls-managed-cu");
    expect(prismaMock.enrollment.update).toHaveBeenCalledWith({
      where: { id: "e9" },
      data: { classId: "cls-managed-cu", classJoinedAt: new Date("2026-03-01") },
    });
  });

  it("không sinh ClassMembership trùng khi lần chạy trước đã tạo (chạy lại sau khi hỏng giữa chừng)", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.class.findFirst.mockResolvedValue({ id: "cls-managed" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01") },
      { id: "e2", userId: "s2", enrolledAt: new Date("2026-02-01") },
    ]);
    // s1 đã có hàng lịch sử từ lần chạy hỏng trước.
    prismaMock.classMembership.findMany.mockResolvedValue([{ userId: "s1" }]);

    await backfillCourseClasses("c1");

    expect(prismaMock.classMembership.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ userId: "s2" })],
    });
  });

  it("ghi lịch sử TRƯỚC khi gán classId — hỏng giữa chừng thì lần chạy sau vá được", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: "u-owner" });
    prismaMock.enrollment.findMany.mockResolvedValue([
      { id: "e1", userId: "s1", enrolledAt: new Date("2026-01-01") },
    ]);
    prismaMock.class.create.mockResolvedValue({ id: "cls-managed" });

    const order: string[] = [];
    prismaMock.classMembership.createMany.mockImplementation(async () => {
      order.push("membership");
      return { count: 1 };
    });
    prismaMock.enrollment.update.mockImplementation(async () => {
      order.push("enrollment");
      return {};
    });

    await backfillCourseClasses("c1");

    // Ngược lại (gán classId trước) thì ghi danh rơi khỏi diện `classId: null`
    // của lần chạy sau và VĨNH VIỄN mất hàng lịch sử.
    expect(order).toEqual(["membership", "enrollment"]);
  });

  it("ném lỗi khi khóa không tồn tại", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    await expect(backfillCourseClasses("nope")).rejects.toThrow("Course not found");
  });
});

describe("backfillCourseCompletedAt", () => {
  it("đánh dấu tốt nghiệp cho học viên đã xong đủ bài bắt buộc", async () => {
    prismaMock.lesson.count.mockResolvedValue(3); // 3 bài bắt buộc
    prismaMock.lessonProgress.groupBy.mockResolvedValue([
      { userId: "s1", _count: { _all: 3 } }, // đủ
      { userId: "s2", _count: { _all: 2 } }, // thiếu
    ]);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });

    expect(await backfillCourseCompletedAt("c1")).toBe(1);
    expect(prismaMock.enrollment.updateMany).toHaveBeenCalledWith({
      where: { courseId: "c1", userId: { in: ["s1"] }, completedAt: null },
      data: { completedAt: expect.any(Date) },
    });
  });

  it("khóa không có bài bắt buộc nào thì không ai tốt nghiệp (khớp isCourseComplete)", async () => {
    prismaMock.lesson.count.mockResolvedValue(0);

    expect(await backfillCourseCompletedAt("c1")).toBe(0);
    expect(prismaMock.lessonProgress.groupBy).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it("không ai đủ điều kiện thì không ghi gì", async () => {
    prismaMock.lesson.count.mockResolvedValue(3);
    prismaMock.lessonProgress.groupBy.mockResolvedValue([{ userId: "s1", _count: { _all: 1 } }]);

    expect(await backfillCourseCompletedAt("c1")).toBe(0);
    expect(prismaMock.enrollment.updateMany).not.toHaveBeenCalled();
  });

  it("chỉ đếm bài BẮT BUỘC của đúng khóa đó, và chỉ tiến độ COMPLETED", async () => {
    prismaMock.lesson.count.mockResolvedValue(2);
    prismaMock.lessonProgress.groupBy.mockResolvedValue([{ userId: "s1", _count: { _all: 2 } }]);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });

    await backfillCourseCompletedAt("c1");

    expect(prismaMock.lesson.count).toHaveBeenCalledWith({
      where: { module: { courseId: "c1" }, optional: false },
    });
    expect(prismaMock.lessonProgress.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: "COMPLETED",
          lesson: { optional: false, module: { courseId: "c1" } },
        },
      }),
    );
  });
});
