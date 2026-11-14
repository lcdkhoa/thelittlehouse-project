import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));

import { getStudentToday } from "./student-today";

describe("getStudentToday", () => {
  const userId = "student-1";
  const now = new Date("2026-11-09T08:00:00Z"); // 15:00 VN time on Nov 9, 2026

  beforeEach(() => {
    resetPrismaMock();
    vi.clearAllMocks();
  });

  it("trả về rỗng khi học sinh chưa ghi danh khoá nào", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);

    const res = await getStudentToday(userId, now);
    expect(res).toEqual({
      overdue: [],
      overdueTotal: 0,
      upcoming: [],
      remarks: [],
      dueTodayCount: 0,
    });
  });

  it("hạn đè lớp MANAGED vs hạn khoá: dùng hạn của lớp MANAGED", async () => {
    const courseDue = new Date("2026-11-12T10:00:00Z");
    const classDue = new Date("2026-11-14T10:00:00Z");

    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-managed-1",
        class: { id: "cls-managed-1", title: "Lớp 9A2", kind: "MANAGED" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons: [
                {
                  id: "l1",
                  title: "Bài tập 1",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: {
                    id: "a1",
                    dueAt: courseDue,
                    maxPoints: 10,
                  },
                },
              ],
            },
          ],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      {
        moduleId: null,
        sectionId: null,
        lessonId: "l1",
        windowSet: false,
        availableFrom: null,
        availableUntil: null,
        dueSet: true,
        dueAt: classDue,
        passwordSet: false,
        passwordHash: null,
      },
    ]);

    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);

    const res = await getStudentToday(userId, now);
    expect(res.upcoming).toHaveLength(1);
    expect(res.upcoming[0]).toMatchObject({
      kind: "DUE",
      at: classDue,
      courseId: "c1",
      courseSlug: "toan-9",
      courseTitle: "Toán 9",
      className: "Lớp 9A2",
      lessonId: "l1",
      title: "Bài tập 1",
      status: "NOT_SUBMITTED",
    });
  });

  it("lớp OPEN theo hạn khoá: không áp override của lớp MANAGED khác", async () => {
    const courseDue = new Date("2026-11-12T10:00:00Z");

    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-open-1",
        class: { id: "cls-open-1", title: "Tự học", kind: "OPEN" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons: [
                {
                  id: "l1",
                  title: "Bài tập 1",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: {
                    id: "a1",
                    dueAt: courseDue,
                    maxPoints: 10,
                  },
                },
              ],
            },
          ],
        },
      },
    ]);

    // Override truy vấn qua viewerOverrideWhere(userId) chỉ match lớp MANAGED của học sinh => rỗng
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);

    const res = await getStudentToday(userId, now);
    expect(res.upcoming).toHaveLength(1);
    expect(res.upcoming[0]).toMatchObject({
      kind: "DUE",
      at: courseDue,
      className: null, // Lớp OPEN thì className là null
      status: "NOT_SUBMITTED",
    });
  });

  it("dueSet:true dueAt:null => không có DUE", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-managed-1",
        class: { id: "cls-managed-1", title: "Lớp 9A2", kind: "MANAGED" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons: [
                {
                  id: "l1",
                  title: "Bài tập 1",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: {
                    id: "a1",
                    dueAt: new Date("2026-11-12T10:00:00Z"),
                    maxPoints: 10,
                  },
                },
              ],
            },
          ],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      {
        moduleId: null,
        sectionId: null,
        lessonId: "l1",
        windowSet: false,
        availableFrom: null,
        availableUntil: null,
        dueSet: true,
        dueAt: null, // Xoá hạn
        passwordSet: false,
        passwordHash: null,
      },
    ]);

    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);

    const res = await getStudentToday(userId, now);
    expect(res.upcoming).toHaveLength(0);
    expect(res.overdue).toHaveLength(0);
  });

  it("bài đã nộp => SUBMITTED", async () => {
    const dueAt = new Date("2026-11-12T10:00:00Z");

    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-open-1",
        class: { id: "cls-open-1", title: "Tự học", kind: "OPEN" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons: [
                {
                  id: "l1",
                  title: "Bài tập 1",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: {
                    id: "a1",
                    dueAt,
                    maxPoints: 10,
                  },
                },
              ],
            },
          ],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([
      {
        id: "sub-1",
        assignmentId: "a1",
        userId,
        status: "SUBMITTED",
        grade: null,
        feedback: null,
        gradedAt: null,
        gradedById: null,
        assignment: {
          id: "a1",
          maxPoints: 10,
          lesson: {
            id: "l1",
            title: "Bài tập 1",
            module: {
              course: { id: "c1", slug: "toan-9", visibility: "PUBLIC", owner: { name: "Cô Mai" } },
            },
          },
        },
      },
    ]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);

    const res = await getStudentToday(userId, now);
    expect(res.upcoming).toHaveLength(1);
    expect(res.upcoming[0].status).toBe("SUBMITTED");
  });

  it("quá hạn chưa nộp => overdue", async () => {
    const pastDue = new Date("2026-11-05T10:00:00Z"); // 4 ngày trước

    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-managed-1",
        class: { id: "cls-managed-1", title: "Lớp 9A2", kind: "MANAGED" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons: [
                {
                  id: "l1",
                  title: "Bài tập 1",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: {
                    id: "a1",
                    dueAt: pastDue,
                    maxPoints: 10,
                  },
                },
              ],
            },
          ],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);

    const res = await getStudentToday(userId, now);
    expect(res.overdue).toHaveLength(1);
    expect(res.overdue[0]).toMatchObject({
      kind: "DUE",
      at: pastDue,
      status: "OVERDUE",
      lessonId: "l1",
      className: "Lớp 9A2",
    });
    // Không nằm trong upcoming
    expect(res.upcoming).toHaveLength(0);
  });

  it("OPENS chỉ khi trong khoảng rangeDays", async () => {
    const inRangeOpens = new Date("2026-11-12T08:00:00Z"); // 3 ngày tới
    const outRangeOpens = new Date("2026-11-20T08:00:00Z"); // 11 ngày tới (> 7 ngày)
    const pastOpens = new Date("2026-11-01T08:00:00Z"); // Quá khứ

    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-open-1",
        class: { id: "cls-open-1", title: "Tự học", kind: "OPEN" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons: [
                {
                  id: "l1",
                  title: "Bài 1",
                  type: "READING",
                  availableFrom: inRangeOpens,
                  assignment: null,
                },
                {
                  id: "l2",
                  title: "Bài 2",
                  type: "READING",
                  availableFrom: outRangeOpens,
                  assignment: null,
                },
                {
                  id: "l3",
                  title: "Bài 3",
                  type: "READING",
                  availableFrom: pastOpens,
                  assignment: null,
                },
              ],
            },
          ],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);

    const res = await getStudentToday(userId, now, { rangeDays: 7 });
    expect(res.upcoming).toHaveLength(1);
    expect(res.upcoming[0]).toMatchObject({
      kind: "OPENS",
      at: inRangeOpens,
      lessonId: "l1",
      title: "Bài 1",
    });
  });

  it("LIVE lớp khác bị loại, url null ngoài khung giờ", async () => {
    // Session 1: Lớp của học sinh, diễn ra lúc now + 10 phút (trong window vì now nằm trong [startsAt - 60m, startsAt + 60m])
    const session1Starts = new Date(now.getTime() + 10 * 60_000);
    // Session 2: Lớp khác
    const session2Starts = new Date(now.getTime() + 20 * 60_000);
    // Session 3: Không có lớp (toàn khoá), nhưng starts sau 5 ngày (ngoài join window)
    const session3Starts = new Date(now.getTime() + 5 * 24 * 60 * 60_000);

    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-managed-1",
        class: { id: "cls-managed-1", title: "Lớp 9A2", kind: "MANAGED" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([
      {
        id: "live-1",
        courseId: "c1",
        classId: "cls-managed-1",
        title: "Buổi live 1",
        url: "https://meet.google.com/abc-defg-hij",
        startsAt: session1Starts,
        durationMinutes: 60,
        course: { id: "c1", slug: "toan-9", title: "Toán 9" },
      },
      {
        id: "live-2",
        courseId: "c1",
        classId: "cls-other-class",
        title: "Buổi live 2 lớp khác",
        url: "https://meet.google.com/xyz",
        startsAt: session2Starts,
        durationMinutes: 60,
        course: { id: "c1", slug: "toan-9", title: "Toán 9" },
      },
      {
        id: "live-3",
        courseId: "c1",
        classId: null, // Toàn khoá
        title: "Buổi live 3",
        url: "https://meet.google.com/future",
        startsAt: session3Starts,
        durationMinutes: 60,
        course: { id: "c1", slug: "toan-9", title: "Toán 9" },
      },
    ]);

    const res = await getStudentToday(userId, now);
    // live-2 bị loại vì lớp khác; live-1 và live-3 được giữ
    expect(res.upcoming).toHaveLength(2);
    expect(res.upcoming[0]).toMatchObject({
      kind: "LIVE",
      title: "Buổi live 1",
      liveUrl: "https://meet.google.com/abc-defg-hij", // Trong window
    });
    expect(res.upcoming[1]).toMatchObject({
      kind: "LIVE",
      title: "Buổi live 3",
      liveUrl: null, // Ngoài window
    });
  });

  it("lời phê: > 14 ngày hoặc rỗng bị loại; status GRADED/RETURNED", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-open-1",
        class: { id: "cls-open-1", title: "Tự học", kind: "OPEN" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);

    const gradedAtRecent = new Date(now.getTime() - 2 * 24 * 60 * 60_000); // 2 ngày trước
    const gradedAtReturned = new Date(now.getTime() - 4 * 24 * 60 * 60_000); // 4 ngày trước
    const gradedAtOld = new Date(now.getTime() - 15 * 24 * 60 * 60_000); // 15 ngày trước (> 14 ngày)

    prismaMock.submission.findMany.mockResolvedValue([
      {
        id: "sub-1",
        assignmentId: "a1",
        userId,
        status: "GRADED",
        grade: 9,
        feedback: "Làm bài rất tốt!",
        gradedAt: gradedAtRecent,
        gradedById: "teacher-1",
        assignment: {
          id: "a1",
          maxPoints: 10,
          lesson: {
            id: "l1",
            title: "Bài tập 1",
            module: {
              course: { id: "c1", slug: "toan-9", visibility: "PUBLIC", owner: { name: "Cô Mai" } },
            },
          },
        },
      },
      {
        id: "sub-2",
        assignmentId: "a2",
        userId,
        status: "RETURNED",
        grade: null,
        feedback: "Cần trình bày lại bước 2.",
        gradedAt: gradedAtReturned,
        gradedById: null,
        assignment: {
          id: "a2",
          maxPoints: 10,
          lesson: {
            id: "l2",
            title: "Bài tập 2",
            module: {
              course: { id: "c1", slug: "toan-9", visibility: "PUBLIC", owner: { name: "Cô Mai" } },
            },
          },
        },
      },
      {
        id: "sub-3",
        assignmentId: "a3",
        userId,
        status: "GRADED",
        grade: 8,
        feedback: "Đã quá 14 ngày",
        gradedAt: gradedAtOld,
        gradedById: null,
        assignment: {
          id: "a3",
          maxPoints: 10,
          lesson: {
            id: "l3",
            title: "Bài tập 3",
            module: {
              course: { id: "c1", slug: "toan-9", visibility: "PUBLIC", owner: { name: "Cô Mai" } },
            },
          },
        },
      },
      {
        id: "sub-4",
        assignmentId: "a4",
        userId,
        status: "GRADED",
        grade: 10,
        feedback: "   ", // Trắng / rỗng
        gradedAt: gradedAtRecent,
        gradedById: null,
        assignment: {
          id: "a4",
          maxPoints: 10,
          lesson: {
            id: "l4",
            title: "Bài tập 4",
            module: {
              course: { id: "c1", slug: "toan-9", visibility: "PUBLIC", owner: { name: "Cô Mai" } },
            },
          },
        },
      },
      {
        id: "sub-5",
        assignmentId: "a5",
        userId,
        status: "SUBMITTED", // Chưa chấm
        grade: null,
        feedback: null,
        gradedAt: null,
        gradedById: null,
        assignment: {
          id: "a5",
          maxPoints: 10,
          lesson: {
            id: "l5",
            title: "Bài tập 5",
            module: {
              course: { id: "c1", slug: "toan-9", visibility: "PUBLIC", owner: { name: "Cô Mai" } },
            },
          },
        },
      },
    ]);

    prismaMock.user.findMany.mockResolvedValue([{ id: "teacher-1", name: "Thầy Hùng" }]);

    const res = await getStudentToday(userId, now);
    expect(res.remarks).toHaveLength(2);
    expect(res.remarks[0]).toMatchObject({
      submissionId: "sub-1",
      lessonTitle: "Bài tập 1",
      grade: 9,
      maxPoints: 10,
      feedback: "Làm bài rất tốt!",
      status: "GRADED",
      teacherName: "Thầy Hùng",
    });
    expect(res.remarks[1]).toMatchObject({
      submissionId: "sub-2",
      lessonTitle: "Bài tập 2",
      grade: null,
      feedback: "Cần trình bày lại bước 2.",
      status: "RETURNED",
      teacherName: "Cô Mai", // Fallback sang course owner
    });
  });

  it("khoá DRAFT bị loại khỏi kết quả", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c-draft",
        classId: "cls-draft",
        class: { id: "cls-draft", title: "Tự học", kind: "OPEN" },
        course: {
          id: "c-draft",
          slug: "draft-course",
          title: "Khoá nháp",
          visibility: "DRAFT",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons: [
                {
                  id: "l1",
                  title: "Bài nháp",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: {
                    id: "a1",
                    dueAt: new Date("2026-11-12T10:00:00Z"),
                    maxPoints: 10,
                  },
                },
              ],
            },
          ],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([
      {
        id: "sub-draft",
        assignmentId: "a-draft",
        userId,
        status: "GRADED",
        grade: 10,
        feedback: "Lời phê khoá nháp",
        gradedAt: new Date(now.getTime() - 24 * 60 * 60_000),
        gradedById: null,
        assignment: {
          id: "a-draft",
          maxPoints: 10,
          lesson: {
            id: "l-draft",
            title: "Bài nháp",
            module: {
              course: {
                id: "c-draft",
                slug: "draft",
                visibility: "DRAFT",
                owner: { name: "Cô Mai" },
              },
            },
          },
        },
      },
    ]);

    const res = await getStudentToday(userId, now);
    expect(res.upcoming).toHaveLength(0);
    expect(res.overdue).toHaveLength(0);
    expect(res.remarks).toHaveLength(0);
  });

  it("giới hạn số dòng theo opts (upcomingLimit, remarksLimit) và overdue tối đa 20", async () => {
    // Tạo 10 lessons upcoming
    const lessons = Array.from({ length: 10 }, (_, i) => ({
      id: `l-${i}`,
      title: `Bài ${i}`,
      type: "ASSIGNMENT" as const,
      availableFrom: null,
      assignment: {
        id: `a-${i}`,
        dueAt: new Date(now.getTime() + (i + 1) * 60 * 60_000),
        maxPoints: 10,
      },
    }));

    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-1",
        class: { id: "cls-1", title: "Tự học", kind: "OPEN" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons,
            },
          ],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);

    // 10 remarks
    const submissions = Array.from({ length: 10 }, (_, i) => ({
      id: `sub-${i}`,
      assignmentId: `a-${i}`,
      userId,
      status: "GRADED" as const,
      grade: 9,
      feedback: `Nhận xét ${i}`,
      gradedAt: new Date(now.getTime() - (i + 1) * 60 * 60_000),
      gradedById: null,
      assignment: {
        id: `a-${i}`,
        maxPoints: 10,
        lesson: {
          id: `l-${i}`,
          title: `Bài ${i}`,
          module: {
            course: {
              id: "c1",
              slug: "toan-9",
              visibility: "PUBLIC" as const,
              owner: { name: "Cô Mai" },
            },
          },
        },
      },
    }));
    prismaMock.submission.findMany.mockResolvedValue(submissions);

    // Mặc định upcomingLimit=5, remarksLimit=3
    const res = await getStudentToday(userId, now);
    expect(res.upcoming).toHaveLength(5);
    expect(res.remarks).toHaveLength(3);

    // Custom limit
    const custom = await getStudentToday(userId, now, { upcomingLimit: 2, remarksLimit: 1 });
    expect(custom.upcoming).toHaveLength(2);
    expect(custom.remarks).toHaveLength(1);
  });

  it("dueTodayCount theo giờ VN (mốc 23:30 UTC = sáng hôm sau ở VN)", async () => {
    // 2026-11-09T23:30:00Z = 2026-11-10T06:30:00+07:00 (Sáng ngày 10 ở VN)
    const testNow = new Date("2026-11-09T23:30:00Z");

    // Bài 1: due vào 20:00 ngày 10 ở VN = 2026-11-10T13:00:00Z => trong ngày hôm nay ở VN!
    const dueToday = new Date("2026-11-10T13:00:00Z");
    // Bài 2: due vào 22:00 ngày 9 ở VN = 2026-11-09T15:00:00Z => ngày hôm qua ở VN!
    const dueYesterday = new Date("2026-11-09T15:00:00Z");
    // Bài 3: due vào ngày 11 ở VN = 2026-11-11T13:00:00Z => ngày mai ở VN!
    const dueTomorrow = new Date("2026-11-11T13:00:00Z");
    // Bài 4: due vào 18:00 ngày 10 ở VN, nhưng ĐÃ NỘP
    const dueTodaySubmitted = new Date("2026-11-10T11:00:00Z");
    // Bài 5: due vào 05:00 sáng ngày 10 ở VN = 2026-11-09T22:00:00Z => cùng ngày VN nhưng đã quá hạn trước now (D-443 S1)!
    const dueEarlierToday = new Date("2026-11-09T22:00:00Z");

    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-1",
        class: { id: "cls-1", title: "Tự học", kind: "OPEN" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons: [
                {
                  id: "l1",
                  title: "Bài 1",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: { id: "a1", dueAt: dueToday, maxPoints: 10 },
                },
                {
                  id: "l2",
                  title: "Bài 2",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: { id: "a2", dueAt: dueYesterday, maxPoints: 10 },
                },
                {
                  id: "l3",
                  title: "Bài 3",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: { id: "a3", dueAt: dueTomorrow, maxPoints: 10 },
                },
                {
                  id: "l4",
                  title: "Bài 4",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: { id: "a4", dueAt: dueTodaySubmitted, maxPoints: 10 },
                },
                {
                  id: "l5",
                  title: "Bài 5 (hạn qua sáng nay)",
                  type: "ASSIGNMENT",
                  availableFrom: null,
                  assignment: { id: "a5", dueAt: dueEarlierToday, maxPoints: 10 },
                },
              ],
            },
          ],
        },
      },
    ]);

    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([
      {
        id: "sub-4",
        assignmentId: "a4",
        userId,
        status: "SUBMITTED",
        grade: null,
        feedback: null,
        gradedAt: null,
        gradedById: null,
        assignment: {
          id: "a4",
          maxPoints: 10,
          lesson: {
            id: "l4",
            title: "Bài 4",
            module: {
              course: { id: "c1", slug: "toan-9", visibility: "PUBLIC", owner: { name: "Cô Mai" } },
            },
          },
        },
      },
    ]);

    const res = await getStudentToday(userId, testNow);
    // Chỉ có bài 1 chưa nộp và rơi đúng ngày 10/11 giờ VN và >= now (bài 5 đã qua trước sáng nay không đếm)
    expect(res.dueTodayCount).toBe(1);
  });

  it("overdue tối đa 20 nhưng overdueTotal đếm toàn bộ số bài quá hạn (D-443 S1)", async () => {
    // 25 bài tập quá hạn
    const lessons = Array.from({ length: 25 }, (_, i) => ({
      id: `l-overdue-${i}`,
      title: `Bài quá hạn ${i}`,
      type: "ASSIGNMENT",
      availableFrom: null,
      assignment: {
        id: `a-overdue-${i}`,
        dueAt: new Date(now.getTime() - (i + 1) * 3600_000), // trong quá khứ
        maxPoints: 10,
      },
    }));

    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-1",
        class: { id: "cls-1", title: "Tự học", kind: "OPEN" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [
            {
              id: "m1",
              title: "Chương 1",
              availableFrom: null,
              sections: [],
              lessons,
            },
          ],
        },
      },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.liveSession.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);

    const res = await getStudentToday(userId, now);
    expect(res.overdue).toHaveLength(20);
    expect(res.overdueTotal).toBe(25);
  });

  it("liveSession lọc đúng theo cận dưới startsAt >= now - 24h (loại >24h, giữ <=24h) (D-443 S1)", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        courseId: "c1",
        classId: "cls-1",
        class: { id: "cls-1", title: "Tự học", kind: "OPEN" },
        course: {
          id: "c1",
          slug: "toan-9",
          title: "Toán 9",
          visibility: "PUBLIC",
          owner: { name: "Cô Mai" },
          modules: [],
        },
      },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);

    const sessionOldStarts = new Date(now.getTime() - 25 * 60 * 60 * 1000); // 25h trước (> 24h)
    const sessionRecentStarts = new Date(now.getTime() - 23 * 60 * 60 * 1000); // 23h trước (<= 24h)

    const allSessions = [
      {
        id: "live-old",
        courseId: "c1",
        classId: null,
        title: "Buổi live quá 24h trước",
        url: "https://meet.google.com/old",
        startsAt: sessionOldStarts,
        durationMinutes: 26 * 60, // còn hạn đến now + 1h nếu lọt qua DB
        course: { id: "c1", slug: "toan-9", title: "Toán 9" },
      },
      {
        id: "live-recent",
        courseId: "c1",
        classId: null,
        title: "Buổi live trong vòng 24h",
        url: "https://meet.google.com/recent",
        startsAt: sessionRecentStarts,
        durationMinutes: 25 * 60, // còn hạn đến now + 2h
        course: { id: "c1", slug: "toan-9", title: "Toán 9" },
      },
    ];

    prismaMock.liveSession.findMany.mockImplementation(
      async (args?: { where?: { startsAt?: { gte?: Date; lte?: Date } } }) => {
        const gte = args?.where?.startsAt?.gte;
        const lte = args?.where?.startsAt?.lte;
        return allSessions.filter((s) => {
          if (gte && s.startsAt < gte) return false;
          if (lte && s.startsAt > lte) return false;
          return true;
        }) as unknown as Awaited<ReturnType<typeof prismaMock.liveSession.findMany>>;
      },
    );

    const res = await getStudentToday(userId, now, { rangeDays: 7 });

    // sessionOld (25h trước) bị chặn bởi where.startsAt.gte >= now - 24h;
    // sessionRecent (23h trước) thoả mãn where.startsAt.gte và xuất hiện trong upcoming
    expect(res.upcoming).toHaveLength(1);
    expect(res.upcoming[0].title).toBe("Buổi live trong vòng 24h");
  });
});
