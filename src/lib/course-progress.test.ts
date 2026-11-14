import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./class-roster", () => ({ getClassMemberIds: vi.fn() }));

import { getCourseProgress, getCoursesProgressSummary } from "./course-progress";
import { getClassMemberIds } from "./class-roster";

const mockedGetClassMemberIds = vi.mocked(getClassMemberIds);

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("getCourseProgress", () => {
  it("treats userIds=[] as nobody — skips enrollment query and returns empty progress", async () => {
    prismaMock.module.findMany.mockResolvedValue([
      {
        id: "m1",
        title: "Mod 1",
        sortOrder: 0,
        lessons: [{ id: "l1" }, { id: "l2" }],
      },
    ]);

    const result = await getCourseProgress("c1", []);

    expect(prismaMock.enrollment.findMany).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.findMany).not.toHaveBeenCalled();
    expect(result.totalStudents).toBe(0);
    expect(result.byUser.size).toBe(0);
    expect(result.totalLessons).toBe(2);
    expect(result.byModule[0]?.completedUsers).toBe(0);
  });

  it("empty module never counts as completed by everyone (every([]) is true otherwise)", async () => {
    prismaMock.module.findMany.mockResolvedValue([
      { id: "m-empty", title: "Empty", sortOrder: 0, lessons: [] },
      {
        id: "m-full",
        title: "Full",
        sortOrder: 1,
        lessons: [{ id: "l1" }],
      },
    ]);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { userId: "u1", lastLessonId: null },
      { userId: "u2", lastLessonId: "l1" },
    ]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([
      { userId: "u1", lessonId: "l1" },
      { userId: "u2", lessonId: "l1" },
    ]);

    const result = await getCourseProgress("c1");

    expect(result.byModule[0]).toMatchObject({
      moduleId: "m-empty",
      totalLessons: 0,
      completedUsers: 0,
    });
    expect(result.byModule[1]).toMatchObject({
      moduleId: "m-full",
      totalLessons: 1,
      completedUsers: 2,
    });
  });

  it("when userIds omitted, loads all enrollments and counts unique completed lessons per user", async () => {
    prismaMock.module.findMany.mockResolvedValue([
      {
        id: "m1",
        title: "M1",
        sortOrder: 0,
        lessons: [{ id: "l1" }, { id: "l2" }],
      },
    ]);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { userId: "u1", lastLessonId: "l2" },
      { userId: "u2", lastLessonId: null },
    ]);
    // Duplicate COMPLETED rows for same lesson must not inflate the Set size.
    prismaMock.lessonProgress.findMany.mockResolvedValue([
      { userId: "u1", lessonId: "l1" },
      { userId: "u1", lessonId: "l1" },
      { userId: "u1", lessonId: "l2" },
    ]);

    const result = await getCourseProgress("c1");

    expect(prismaMock.enrollment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courseId: "c1" } }),
    );
    expect(result.byUser.get("u1")).toEqual({ completed: 2, lastLessonId: "l2" });
    expect(result.byUser.get("u2")).toEqual({ completed: 0, lastLessonId: null });
    expect(result.byModule[0]?.completedUsers).toBe(1); // only u1 finished both
  });

  it("scopes to userIds when provided and skips lessonProgress when there are no lessons", async () => {
    prismaMock.module.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1", lastLessonId: null }]);

    const result = await getCourseProgress("c1", ["u1"]);

    expect(prismaMock.enrollment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courseId: "c1", userId: { in: ["u1"] } } }),
    );
    expect(prismaMock.lessonProgress.findMany).not.toHaveBeenCalled();
    expect(result.totalLessons).toBe(0);
    expect(result.byUser.get("u1")?.completed).toBe(0);
  });

  it("module completedUsers only counts students who finished every lesson in that module", async () => {
    prismaMock.module.findMany.mockResolvedValue([
      {
        id: "m1",
        title: "M1",
        sortOrder: 0,
        lessons: [{ id: "a" }, { id: "b" }],
      },
    ]);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { userId: "partial", lastLessonId: "a" },
      { userId: "done", lastLessonId: "b" },
      { userId: "none", lastLessonId: null },
    ]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([
      { userId: "partial", lessonId: "a" },
      { userId: "done", lessonId: "a" },
      { userId: "done", lessonId: "b" },
    ]);

    const result = await getCourseProgress("c1");

    expect(result.byModule[0]?.completedUsers).toBe(1);
    expect(result.byUser.get("partial")?.completed).toBe(1);
    expect(result.byUser.get("done")?.completed).toBe(2);
  });

  it("class k1: giữ học sinh đã rời khoá trong byUser và totalStudents", async () => {
    mockedGetClassMemberIds.mockResolvedValue(["u1", "u2"]);
    prismaMock.module.findMany.mockResolvedValue([
      { id: "m1", title: "M1", sortOrder: 0, lessons: [{ id: "l1" }, { id: "l2" }] },
    ]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ userId: "u1", lastLessonId: "l1" }]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([
      { userId: "u1", lessonId: "l1" },
      { userId: "u2", lessonId: "l1" },
      { userId: "u2", lessonId: "l2" },
    ]);

    const result = await getCourseProgress("c1", { classId: "k1" });

    expect(result.byUser.get("u2")).toEqual({ completed: 2, lastLessonId: null });
    expect(result.byUser.get("u1")?.lastLessonId).toBe("l1");
    expect(result.totalStudents).toBe(2);

    const enrolledOnly = await getCourseProgress("c1");
    expect(enrolledOnly.byUser.has("u2")).toBe(false);
    expect(enrolledOnly.totalStudents).toBe(1);
  });
});

describe("getCoursesProgressSummary", () => {
  it("returns empty Map and performs no queries when courseIds is empty", async () => {
    const out = await getCoursesProgressSummary([]);
    expect(out.size).toBe(0);
    expect(prismaMock.module.findMany).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.groupBy).not.toHaveBeenCalled();
  });

  it("avgPercent is 0 when a course has no students or no lessons (no divide-by-zero)", async () => {
    prismaMock.module.findMany.mockResolvedValue([
      { courseId: "c-no-lessons", _count: { lessons: 0 } },
      { courseId: "c-has-lessons", _count: { lessons: 4 } },
    ]);
    prismaMock.enrollment.groupBy.mockResolvedValue([
      { courseId: "c-has-lessons", _count: { _all: 0 } },
      { courseId: "c-empty-enroll", _count: { _all: 3 } },
    ]);
    prismaMock.lessonProgress.count
      .mockResolvedValueOnce(0) // c-no-lessons
      .mockResolvedValueOnce(0) // c-has-lessons
      .mockResolvedValueOnce(5); // c-empty-enroll (no modules ⇒ lessons=0)

    const out = await getCoursesProgressSummary([
      "c-no-lessons",
      "c-has-lessons",
      "c-empty-enroll",
    ]);

    expect(out.get("c-no-lessons")).toEqual({ students: 0, avgPercent: 0 });
    expect(out.get("c-has-lessons")).toEqual({ students: 0, avgPercent: 0 });
    expect(out.get("c-empty-enroll")).toEqual({ students: 3, avgPercent: 0 });
  });

  it("aggregates lessons across modules and rounds class average percent", async () => {
    prismaMock.module.findMany.mockResolvedValue([
      { courseId: "c1", _count: { lessons: 2 } },
      { courseId: "c1", _count: { lessons: 3 } }, // 5 lessons total
    ]);
    prismaMock.enrollment.groupBy.mockResolvedValue([{ courseId: "c1", _count: { _all: 2 } }]);
    // denom = 2 students × 5 lessons = 10; 7 completed ⇒ 70%
    prismaMock.lessonProgress.count.mockResolvedValue(7);

    const out = await getCoursesProgressSummary(["c1"]);

    expect(out.get("c1")).toEqual({ students: 2, avgPercent: 70 });
  });

  it("rounds .5 avgPercent with Math.round (e.g. 1/3 → 33%)", async () => {
    prismaMock.module.findMany.mockResolvedValue([{ courseId: "c1", _count: { lessons: 1 } }]);
    prismaMock.enrollment.groupBy.mockResolvedValue([{ courseId: "c1", _count: { _all: 3 } }]);
    prismaMock.lessonProgress.count.mockResolvedValue(1); // 1/3 ≈ 33.33 → 33

    const out = await getCoursesProgressSummary(["c1"]);
    expect(out.get("c1")?.avgPercent).toBe(33);
  });
});
