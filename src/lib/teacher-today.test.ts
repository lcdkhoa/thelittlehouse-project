import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./teacher-hub", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./teacher-hub")>();
  return {
    ...actual,
    getGradingQueueCounts: vi.fn(),
    getAttentionItems: vi.fn(),
    getSubmittedLessonsQueue: vi.fn(),
    managedSubmissionScope: vi.fn(),
  };
});

import {
  getAttentionItems,
  getGradingQueueCounts,
  getSubmittedLessonsQueue,
  managedSubmissionScope,
  teacherCourseScope,
} from "./teacher-hub";
import { getTeacherToday, vnDayStart } from "./teacher-today";

const mockedGetGradingQueueCounts = vi.mocked(getGradingQueueCounts);
const mockedGetAttentionItems = vi.mocked(getAttentionItems);
const mockedGetSubmittedLessonsQueue = vi.mocked(getSubmittedLessonsQueue);
const mockedManagedSubmissionScope = vi.mocked(managedSubmissionScope);

const owner = { id: "owner-1", role: "teacher" };
const coTeacherAccepted = { id: "coteach-1", role: "teacher" };
const coTeacherPending = { id: "pending-1", role: "teacher" };
const admin = { id: "admin-1", role: "admin" };

const NOW = new Date("2026-11-03T09:00:00Z"); // 16:00 Vietnam time on Nov 3, 2026

/** Phạm vi giả: một khoá, một học sinh MANAGED. */
const SCOPE = {
  OR: [{ userId: { in: ["u1"] }, assignment: { lesson: { module: { courseId: "c1" } } } }],
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();

  // Defaults: teacher has courses
  prismaMock.course.count.mockResolvedValue(2);
  prismaMock.course.findFirst.mockResolvedValue({ id: "c1" });
  prismaMock.lesson.findFirst.mockResolvedValue({ id: "lesson-1" });
  prismaMock.enrollment.findFirst.mockResolvedValue({ id: "enrollment-1" });
  mockedManagedSubmissionScope.mockResolvedValue(SCOPE);
  mockedGetGradingQueueCounts.mockResolvedValue({ submitted: 3, returned: 1, total: 4 });
  mockedGetSubmittedLessonsQueue.mockResolvedValue([
    {
      lessonId: "les-1",
      lessonTitle: "Bài tập 1",
      courseId: "c-1",
      courseTitle: "Khoá học 1",
      count: 2,
      oldestSubmittedAt: new Date("2026-11-01T10:00:00Z"),
    },
    {
      lessonId: "les-2",
      lessonTitle: "Bài tập 2",
      courseId: "c-1",
      courseTitle: "Khoá học 1",
      count: 1,
      oldestSubmittedAt: new Date("2026-11-02T15:00:00Z"),
    },
  ]);
  mockedGetAttentionItems.mockResolvedValue([
    {
      kind: "OVERDUE",
      courseId: "c-1",
      courseTitle: "C1",
      lessonId: "l1",
      lessonTitle: "L1",
      count: 4,
    },
    {
      kind: "INTEGRITY",
      courseId: "c-1",
      courseTitle: "C1",
      lessonId: "l2",
      lessonTitle: "L2",
      count: 2,
    },
  ]);
  prismaMock.liveSession.findMany.mockResolvedValue([]);
});

describe("vnDayStart", () => {
  it("trả về 00:00 VN biểu diễn dưới dạng UTC Date cho 23:30 VN", () => {
    // 2026-11-03T16:30:00Z = 23:30 VN ngày 2026-11-03 => đầu ngày VN là 2026-11-02T17:00:00.000Z
    const now = new Date("2026-11-03T16:30:00Z");
    expect(vnDayStart(now).toISOString()).toBe("2026-11-02T17:00:00.000Z");
  });

  it("trả về 00:00 VN biểu diễn dưới dạng UTC Date cho 00:30 VN ngày hôm sau", () => {
    // 2026-11-03T17:30:00Z = 00:30 VN ngày 2026-11-04 => đầu ngày VN là 2026-11-03T17:00:00.000Z
    const now = new Date("2026-11-03T17:30:00Z");
    expect(vnDayStart(now).toISOString()).toBe("2026-11-03T17:00:00.000Z");
  });
});

describe("getTeacherToday", () => {
  it("trả về hasCourses = false khi giáo viên chưa có khoá học nào", async () => {
    prismaMock.course.count.mockResolvedValue(0);

    const result = await getTeacherToday(owner, NOW);

    expect(result.hasCourses).toBe(false);
    expect(result.starter).toEqual({
      hasCourse: false,
      hasLesson: false,
      hasStudent: false,
      firstCourseId: null,
    });
    expect(prismaMock.lesson.findFirst).not.toHaveBeenCalled();
    expect(prismaMock.enrollment.findFirst).not.toHaveBeenCalled();
    expect(result.toGrade.total).toBe(0);
    expect(result.toGrade.lessons).toEqual([]);
    expect(result.toGrade.firstTarget).toBeNull();
    expect(result.returned).toBe(0);
    expect(result.overdue).toBe(0);
    expect(result.integrity).toBe(0);
    expect(result.live).toEqual([]);
  });

  it("gom đúng toGrade (tổng, danh sách bài, firstTarget) và returned", async () => {
    const result = await getTeacherToday(owner, NOW);

    expect(result.hasCourses).toBe(true);
    expect(result.toGrade.total).toBe(3);
    expect(result.toGrade.lessons).toHaveLength(2);
    expect(result.toGrade.firstTarget).toBe("/teach/grading/les-1");
    expect(result.returned).toBe(1);
    expect(result.overdue).toBe(4);
    expect(result.integrity).toBe(2);
  });

  it("khi total toGrade = 0 thì firstTarget = null và lessons rỗng", async () => {
    mockedGetGradingQueueCounts.mockResolvedValue({ submitted: 0, returned: 0, total: 0 });
    mockedGetSubmittedLessonsQueue.mockResolvedValue([]);

    const result = await getTeacherToday(owner, NOW);

    expect(result.toGrade.total).toBe(0);
    expect(result.toGrade.lessons).toEqual([]);
    expect(result.toGrade.firstTarget).toBeNull();
  });

  it("phạm vi khoá: co-teacher ACCEPTED thấy khoá của mình", async () => {
    const acceptedScope = teacherCourseScope(coTeacherAccepted);
    prismaMock.course.count.mockImplementation(async (args) => {
      expect(args?.where).toEqual(acceptedScope);
      return 1;
    });

    const result = await getTeacherToday(coTeacherAccepted, NOW);
    expect(result.hasCourses).toBe(true);
    expect(result.starter.hasCourse).toBe(true);
    expect(prismaMock.course.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: acceptedScope }),
    );
  });

  it("phạm vi khoá: co-teacher PENDING không thấy khoá của mình", async () => {
    const pendingScope = teacherCourseScope(coTeacherPending);
    // Co-teacher pending không có khoá nào khớp
    prismaMock.course.count.mockImplementation(async (args) => {
      expect(args?.where).toEqual(pendingScope);
      return 0;
    });

    const result = await getTeacherToday(coTeacherPending, NOW);
    expect(result.hasCourses).toBe(false);
  });

  it("phạm vi khoá: admin bypass thấy mọi khoá", async () => {
    await getTeacherToday(admin, NOW);
    expect(prismaMock.course.count).toHaveBeenCalledWith({ where: {} });
    expect(prismaMock.liveSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ course: {} }),
      }),
    );
  });

  it("buổi học trực tiếp: lọc bỏ buổi đã kết thúc và buổi ở ngày thứ 8", async () => {
    const startOfToday = vnDayStart(NOW); // 2026-11-02T17:00:00Z (00:00 VN Nov 3)
    // Session 1: Started 2 hours ago, duration 60 mins -> ended 1 hour ago -> BỎ
    const endedSession = {
      id: "live-ended",
      title: "Buổi đã hết giờ",
      url: "https://meet.google.com/abc",
      startsAt: new Date(NOW.getTime() - 2 * 60 * 60 * 1000),
      durationMinutes: 60,
      course: { title: "Khoá 1" },
    };
    // Session 2: Starts in 1 hour -> GIỮ
    const upcomingSession = {
      id: "live-today",
      title: "Buổi học hôm nay",
      url: "https://meet.google.com/xyz",
      startsAt: new Date(NOW.getTime() + 1 * 60 * 60 * 1000),
      durationMinutes: 60,
      course: { title: "Khoá 1" },
    };
    // Session 3: Ongoing session (started 30 min ago, duration 60 min) -> GIỮ
    const ongoingSession = {
      id: "live-ongoing",
      title: "Buổi đang diễn ra",
      url: "https://meet.google.com/on",
      startsAt: new Date(NOW.getTime() - 30 * 60 * 1000),
      durationMinutes: 60,
      course: { title: "Khoá 1" },
    };

    prismaMock.liveSession.findMany.mockResolvedValue([
      endedSession,
      upcomingSession,
      ongoingSession,
    ]);

    const result = await getTeacherToday(owner, NOW);

    expect(result.live).toHaveLength(2);
    expect(result.live.map((l) => l.id)).toEqual(["live-today", "live-ongoing"]);
    expect(result.live[0]).toEqual({
      id: "live-today",
      title: "Buổi học hôm nay",
      url: "https://meet.google.com/xyz",
      courseTitle: "Khoá 1",
      startsAt: upcomingSession.startsAt,
      durationMinutes: 60,
    });

    // Kiểm tra phạm vi thời gian truy vấn Prisma: từ startOfToday đến startOfToday + 8 ngày
    const queryStart = new Date(startOfToday.getTime() - 600 * 60_000);
    const expectedEnd = new Date(startOfToday.getTime() + 8 * 24 * 60 * 60 * 1000);
    expect(prismaMock.liveSession.findMany).toHaveBeenCalledWith({
      where: {
        course: teacherCourseScope(owner),
        startsAt: {
          gte: queryStart,
          lt: expectedEnd,
        },
      },
      orderBy: { startsAt: "asc" },
      select: {
        id: true,
        title: true,
        url: true,
        startsAt: true,
        durationMinutes: true,
        course: { select: { title: true } },
      },
    });
  });
  it("tính phạm vi bài nộp một lần và truyền scope vào getGradingQueueCounts, getSubmittedLessonsQueue, truyền now vào getAttentionItems", async () => {
    const scope = {
      OR: [
        { userId: { in: ["u1", "u2"] }, assignment: { lesson: { module: { courseId: "c-1" } } } },
      ],
    };
    mockedManagedSubmissionScope.mockResolvedValue(scope);

    await getTeacherToday(owner, NOW);

    expect(mockedManagedSubmissionScope).toHaveBeenCalledTimes(1);
    expect(mockedManagedSubmissionScope).toHaveBeenCalledWith(owner);
    expect(mockedGetGradingQueueCounts).toHaveBeenCalledWith(owner, undefined, { scope });
    expect(mockedGetSubmittedLessonsQueue).toHaveBeenCalledWith(owner, { take: 5, scope });
    expect(mockedGetAttentionItems).toHaveBeenCalledWith(owner, { now: NOW });
  });

  it("buổi học bắt đầu trước nửa đêm nhưng kết thúc sau now vẫn được hiển thị", async () => {
    const midnightNow = new Date("2026-11-02T17:30:00Z"); // 00:30 VN
    const spanningSession = {
      id: "live-spanning",
      title: "Buổi học xuyên đêm",
      url: "https://meet.google.com/midnight",
      startsAt: new Date("2026-11-02T16:00:00Z"), // 23:00 VN Nov 2 (-60m)
      durationMinutes: 120, // ends 01:00 VN Nov 3
      course: { title: "Khoá 1" },
    };

    prismaMock.liveSession.findMany.mockResolvedValue([spanningSession]);

    const result = await getTeacherToday(owner, midnightNow);

    expect(result.live).toHaveLength(1);
    expect(result.live[0].id).toBe("live-spanning");
  });

  it("có khoá nhưng chưa có bài học thì hasLesson = false", async () => {
    prismaMock.lesson.findFirst.mockResolvedValue(null);

    const result = await getTeacherToday(owner, NOW);

    expect(result.starter.hasCourse).toBe(true);
    expect(result.starter.hasLesson).toBe(false);
  });

  it("có bài học và học sinh khác ghi danh thì starter đủ, firstCourseId lấy từ course.findFirst", async () => {
    prismaMock.course.findFirst.mockResolvedValue({ id: "course-9" });

    const result = await getTeacherToday(owner, NOW);

    expect(result.starter).toEqual({
      hasCourse: true,
      hasLesson: true,
      hasStudent: true,
      firstCourseId: "course-9",
    });
    expect(prismaMock.course.findFirst).toHaveBeenCalledWith({
      where: teacherCourseScope(owner),
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    expect(prismaMock.enrollment.findFirst).toHaveBeenCalledWith({
      where: {
        course: teacherCourseScope(owner),
        userId: { not: owner.id },
      },
      select: { id: true },
    });
  });
});
