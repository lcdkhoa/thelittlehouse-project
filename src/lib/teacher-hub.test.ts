import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./gradebook", () => ({
  buildGradebook: vi.fn(),
}));
vi.mock("./class-roster", () => ({
  getManagedMemberIds: vi.fn(),
  getClassMemberIds: vi.fn(),
}));
vi.mock("./class-schedule", () => ({
  loadClassOverrides: vi.fn(async () => new Map()),
}));

import { getClassMemberIds, getManagedMemberIds } from "./class-roster";
import { loadClassOverrides } from "./class-schedule";
import { buildGradebook } from "./gradebook";
import {
  getAttentionItems,
  getCourseLessonStats,
  getGradingQueue,
  getGradingQueueCounts,
  getOverdueStudentsForLesson,
  getPendingCountByCourse,
  getSubmittedLessonsQueue,
  hasTeacherCourses,
  managedSubmissionScope,
  getStudentDetail,
  teacherCourseScope,
} from "./teacher-hub";

const mockedBuildGradebook = vi.mocked(buildGradebook);
const mockedGetManagedMemberIds = vi.mocked(getManagedMemberIds);
const mockedGetClassMemberIds = vi.mocked(getClassMemberIds);

const teacher = { id: "t1", role: "teacher" };
const admin = { id: "a1", role: "admin" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  // Default: one managed member so existing queue tests still hit submission queries.
  mockedGetManagedMemberIds.mockResolvedValue(["u1"]);
  prismaMock.class.findMany.mockResolvedValue([{ id: "clsA", courseId: "c1", status: "ACTIVE" }]);
  mockedGetClassMemberIds.mockResolvedValue(["u1"]);
  prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
});

describe("teacherCourseScope", () => {
  it("returns an empty filter for admin (sees all courses)", () => {
    expect(teacherCourseScope(admin)).toEqual({});
  });

  it("scopes teacher to owned courses or ACCEPTED co-teacher membership", () => {
    expect(teacherCourseScope(teacher)).toEqual({
      OR: [{ ownerId: "t1" }, { teachers: { some: { userId: "t1", status: "ACCEPTED" } } }],
    });
  });

  it("co-teacher PENDING không khớp scope (chỉ nhận ACCEPTED)", () => {
    const scope = teacherCourseScope(teacher);
    const matchesScope = (course: {
      ownerId: string;
      teachers: { userId: string; status: string }[];
    }) => {
      const or = (scope.OR ?? []) as Array<{
        ownerId?: string;
        teachers?: { some?: { userId?: string; status?: string } };
      }>;
      return or.some((clause) => {
        if (clause.ownerId && clause.ownerId === course.ownerId) return true;
        if (clause.teachers?.some) {
          const cond = clause.teachers.some;
          return course.teachers.some((t) => t.userId === cond.userId && t.status === cond.status);
        }
        return false;
      });
    };

    const coursePendingOnly = {
      ownerId: "other-user",
      teachers: [{ userId: "t1", status: "PENDING" }],
    };
    const courseAccepted = {
      ownerId: "other-user",
      teachers: [{ userId: "t1", status: "ACCEPTED" }],
    };

    expect(matchesScope(coursePendingOnly)).toBe(false);
    expect(matchesScope(courseAccepted)).toBe(true);
  });
});

describe("getGradingQueue", () => {
  it("maps pending submissions with questionCount, attachments, and email name fallback", async () => {
    prismaMock.submission.findMany.mockResolvedValue([
      {
        id: "sub1",
        status: "SUBMITTED",
        submittedAt: new Date("2026-01-15T10:00:00Z"),
        attachments: [{ name: "file.pdf" }],
        user: { id: "u1", name: "  ", email: "student@x.com", image: null },
        assignment: {
          questions: [{ id: "q1", prompt: "Explain", inputKind: "SHORT", maxPoints: 10 }],
          lesson: {
            id: "l1",
            title: "Essay",
            module: { course: { id: "c1", title: "Course 1" } },
          },
        },
      },
      {
        id: "sub2",
        status: "RETURNED",
        submittedAt: new Date("2026-01-10T08:00:00Z"),
        attachments: null,
        user: { id: "u2", name: "Bob", email: "bob@x.com", image: "/img.png" },
        assignment: {
          questions: null,
          lesson: {
            id: "l2",
            title: "Free write",
            module: { course: { id: "c1", title: "Course 1" } },
          },
        },
      },
    ]);

    const queue = await getGradingQueue(teacher);

    expect(queue).toHaveLength(2);
    expect(queue[0]).toMatchObject({
      submissionId: "sub1",
      status: "SUBMITTED",
      student: { id: "u1", name: "student@x.com", email: "student@x.com" },
      lessonTitle: "Essay",
      courseTitle: "Course 1",
      questionCount: 1,
      attachmentCount: 1,
    });
    expect(queue[1]).toMatchObject({
      submissionId: "sub2",
      status: "RETURNED",
      student: { name: "Bob" },
      questionCount: 0,
      attachmentCount: 0,
    });
  });

  it("restricts to one status when asked, and keeps SUBMITTED+RETURNED by default", async () => {
    prismaMock.submission.findMany.mockResolvedValue([]);

    await getGradingQueue(teacher, { status: "RETURNED" });
    expect(prismaMock.submission.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ status: "RETURNED" }) }),
    );

    await getGradingQueue(teacher);
    expect(prismaMock.submission.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: { in: ["SUBMITTED", "RETURNED"] } }),
      }),
    );
  });

  it("orders oldest submissions first and scopes by teacher course filter", async () => {
    prismaMock.submission.findMany.mockResolvedValue([]);

    await getGradingQueue(teacher, { courseId: "c1", take: 10, skip: 2 });

    expect(prismaMock.submission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: { in: ["SUBMITTED", "RETURNED"] },
          AND: [
            {
              OR: [
                { userId: { in: ["u1"] }, assignment: { lesson: { module: { courseId: "c1" } } } },
              ],
            },
            {
              assignment: {
                lesson: {
                  module: {
                    course: {
                      OR: [
                        { ownerId: "t1" },
                        { teachers: { some: { userId: "t1", status: "ACCEPTED" } } },
                      ],
                      id: "c1",
                    },
                  },
                },
              },
            },
          ],
        },
        orderBy: { submittedAt: "asc" },
        skip: 2,
        take: 10,
      }),
    );
  });

  it("bài nộp của HỌC VIÊN TỰ DO không vào hàng chờ chấm (Đ9)", async () => {
    mockedGetManagedMemberIds.mockResolvedValue(["u1"]);
    prismaMock.submission.findMany.mockResolvedValue([]);
    await getGradingQueue(teacher, { courseId: "c1" });
    expect(prismaMock.submission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: [
            {
              OR: [
                { userId: { in: ["u1"] }, assignment: { lesson: { module: { courseId: "c1" } } } },
              ],
            },
            expect.anything(),
          ],
        }),
      }),
    );
  });

  it("khóa không có lớp MANAGED nào ⇒ hàng chờ chấm rỗng, không truy vấn submission", async () => {
    mockedGetManagedMemberIds.mockResolvedValue([]);
    expect(await getGradingQueue(teacher, { courseId: "c1" })).toEqual([]);
    expect(prismaMock.submission.findMany).not.toHaveBeenCalled();
  });
});

describe("getGradingQueueCounts", () => {
  it("aggregates submitted, returned, and total from groupBy", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([
      { status: "SUBMITTED", _count: { _all: 4 } },
      { status: "RETURNED", _count: { _all: 1 } },
    ]);

    const counts = await getGradingQueueCounts(teacher, "c1");

    expect(counts).toEqual({ submitted: 4, returned: 1, total: 5 });
    expect(prismaMock.submission.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ["status"],
        where: expect.objectContaining({
          status: { in: ["SUBMITTED", "RETURNED"] },
          AND: [
            {
              OR: [
                { userId: { in: ["u1"] }, assignment: { lesson: { module: { courseId: "c1" } } } },
              ],
            },
            {
              assignment: {
                lesson: {
                  module: {
                    course: expect.objectContaining({ id: "c1", OR: expect.any(Array) }),
                  },
                },
              },
            },
          ],
        }),
      }),
    );
  });

  it("defaults missing statuses to zero", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([]);

    expect(await getGradingQueueCounts(teacher)).toEqual({
      submitted: 0,
      returned: 0,
      total: 0,
    });
  });

  it("không tính lại phạm vi khi caller truyền sẵn scope", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([]);
    const scope = { userId: { in: ["u-custom"] } };
    await getGradingQueueCounts(teacher, undefined, { scope });
    expect(prismaMock.submission.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ AND: [scope, expect.anything()] }),
      }),
    );
    expect(mockedGetManagedMemberIds).not.toHaveBeenCalled();
  });
});

describe("getAttentionItems", () => {
  it("nhận tham số now tuỳ chọn để so sánh hạn nộp bài", async () => {
    const fixedNow = new Date("2026-11-03T10:00:00Z");
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([]);
    await getAttentionItems(teacher, { now: fixedNow });
    expect(prismaMock.assignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { dueAt: { lt: fixedNow } },
            { lesson: { classOverrides: { some: { dueSet: true, dueAt: { lt: fixedNow } } } } },
          ],
        }),
      }),
    );
  });
  it("returns high-risk integrity warnings grouped per lesson", async () => {
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        id: "att1",
        userId: "u1",
        integrity: { risk: "high", awayCount: 2, copyCount: 1 },
        lesson: {
          id: "l1",
          title: "Midterm",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
      {
        id: "att2",
        userId: "u1",
        integrity: { risk: "high", awayCount: 3, copyCount: 0 },
        lesson: {
          id: "l1",
          title: "Midterm",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
      {
        userId: "u2",
        integrity: { risk: "low" },
        lesson: {
          id: "l1",
          title: "Midterm",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
    ]);
    prismaMock.assignment.findMany.mockResolvedValue([]);
    prismaMock.enrollment.groupBy.mockResolvedValue([]);

    const items = await getAttentionItems(teacher);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "INTEGRITY",
      lessonId: "l1",
      count: 1,
      awayCount: 2,
      copyCount: 1,
    });
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });

  it("một học sinh thi lại hai lượt rủi ro cao ⇒ một mục, count = 1, attemptIds đủ cả hai", async () => {
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        id: "att1",
        userId: "u1",
        integrity: { risk: "high", awayCount: 1, copyCount: 0 },
        lesson: {
          id: "l1",
          title: "Midterm",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
      {
        id: "att2",
        userId: "u1",
        integrity: { risk: "high", awayCount: 2, copyCount: 1 },
        lesson: {
          id: "l1",
          title: "Midterm",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
    ]);
    prismaMock.assignment.findMany.mockResolvedValue([]);

    const items = await getAttentionItems(teacher);

    expect(items).toHaveLength(1);
    expect(items[0].count).toBe(1);
    expect(items[0].attemptIds).toEqual(["att1", "att2"]);
  });

  it("chỉ gom lượt rủi ro cao vào attemptIds, bỏ lượt trung bình và thấp", async () => {
    const lesson = {
      id: "l1",
      title: "Midterm",
      module: { course: { id: "c1", title: "Course 1" } },
    };
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      { id: "h1", userId: "u1", integrity: { risk: "high", awayCount: 1, copyCount: 0 }, lesson },
      { id: "m1", userId: "u2", integrity: { risk: "medium", awayCount: 0, copyCount: 0 }, lesson },
      { id: "l1", userId: "u3", integrity: { risk: "low", awayCount: 0, copyCount: 0 }, lesson },
    ]);
    prismaMock.assignment.findMany.mockResolvedValue([]);

    const items = await getAttentionItems(teacher);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "INTEGRITY", lessonId: "l1", attemptIds: ["h1"] });
  });

  it("returns overdue assignments with missing submission counts", async () => {
    const dueAt = new Date("2020-06-01T00:00:00Z");
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([
      {
        id: "a1",
        dueAt,
        lesson: {
          id: "l2",
          title: "Homework",
          module: { course: { id: "c1", title: "Course 1" } },
          classOverrides: [],
        },
      },
    ]);
    // 7 managed members, 2 submissions in scope ⇒ missing 5 (§13.8 luật 2)
    mockedGetClassMemberIds.mockResolvedValue(["u1", "u2", "u3", "u4", "u5", "u6", "u7"]);
    prismaMock.submission.count.mockResolvedValue(2);

    const items = await getAttentionItems(teacher);

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: "OVERDUE",
      lessonId: "l2",
      count: 5,
      totalStudents: 7,
      dueAt,
    });
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });

  it("§13.8 luật 2: missing dùng CÙNG phạm vi cho enrolled và submissions", async () => {
    const dueAt = new Date("2020-06-01T00:00:00Z");
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([
      {
        id: "a1",
        dueAt,
        lesson: {
          id: "l2",
          title: "Homework",
          module: { course: { id: "c1", title: "Course 1" } },
          classOverrides: [],
        },
      },
    ]);
    // 3 managed members; submission.count is scoped (1 in-class + free learners excluded)
    mockedGetClassMemberIds.mockResolvedValue(["u1", "u2", "u3"]);
    prismaMock.submission.count.mockResolvedValue(1);

    const items = await getAttentionItems(teacher);
    expect(items[0]).toMatchObject({ kind: "OVERDUE", count: 2, totalStudents: 3 });
    expect(prismaMock.submission.count).toHaveBeenCalledWith({
      where: { assignmentId: "a1", userId: { in: ["u1", "u2", "u3"] } },
    });
  });

  it("lists integrity items before overdue items sorted by due date", async () => {
    const olderDue = new Date("2020-01-01T00:00:00Z");
    const newerDue = new Date("2020-02-01T00:00:00Z");
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        id: "att-quiz",
        userId: "u1",
        integrity: { risk: "high", awayCount: 1, copyCount: 0 },
        lesson: {
          id: "l-quiz",
          title: "Quiz",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
    ]);
    prismaMock.assignment.findMany.mockResolvedValue([
      {
        id: "a-new",
        dueAt: newerDue,
        lesson: {
          id: "l-new",
          title: "New HW",
          module: { course: { id: "c1", title: "Course 1" } },
          classOverrides: [],
        },
      },
      {
        id: "a-old",
        dueAt: olderDue,
        lesson: {
          id: "l-old",
          title: "Old HW",
          module: { course: { id: "c1", title: "Course 1" } },
          classOverrides: [],
        },
      },
    ]);
    mockedGetClassMemberIds.mockResolvedValue(["u1", "u2", "u3"]);
    prismaMock.submission.count.mockResolvedValue(0);

    const items = await getAttentionItems(teacher);

    expect(items.map((i) => i.kind)).toEqual(["INTEGRITY", "OVERDUE", "OVERDUE"]);
    expect(items[1]?.lessonId).toBe("l-old");
    expect(items[2]?.lessonId).toBe("l-new");
  });

  it("skips overdue when every enrolled student has already submitted (missing clamp to 0)", async () => {
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([
      {
        id: "a1",
        dueAt: new Date("2020-01-01"),
        lesson: {
          id: "l1",
          title: "Done",
          module: { course: { id: "c1", title: "C" } },
          classOverrides: [],
        },
      },
    ]);
    // More submissions than members (student left after submitting) → missing=0, skip.
    mockedGetClassMemberIds.mockResolvedValue(["u1", "u2", "u3", "u4", "u5"]);
    prismaMock.submission.count.mockResolvedValue(10);

    expect(await getAttentionItems(teacher)).toEqual([]);
  });
});

describe("getPendingCountByCourse", () => {
  it("returns empty Map without assignment lookup when groupBy is empty", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([]);

    const out = await getPendingCountByCourse(teacher);

    expect(out.size).toBe(0);
    expect(prismaMock.assignment.findMany).not.toHaveBeenCalled();
  });

  it("counts only one status when asked, both by default", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([]);

    await getPendingCountByCourse(teacher, { status: "SUBMITTED" });
    expect(prismaMock.submission.groupBy).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ status: "SUBMITTED" }) }),
    );

    await getPendingCountByCourse(teacher);
    expect(prismaMock.submission.groupBy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: { in: ["SUBMITTED", "RETURNED"] } }),
      }),
    );
  });

  it("sums pending submissions per course and skips orphan assignmentIds", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([
      { assignmentId: "a1", _count: { _all: 2 } },
      { assignmentId: "a2", _count: { _all: 3 } },
      { assignmentId: "ghost", _count: { _all: 9 } },
    ]);
    prismaMock.assignment.findMany.mockResolvedValue([
      { id: "a1", lesson: { module: { courseId: "c1" } } },
      { id: "a2", lesson: { module: { courseId: "c1" } } },
      // ghost intentionally missing → skipped
    ]);

    const out = await getPendingCountByCourse(admin);

    expect(out.get("c1")).toBe(5);
    expect(out.has("ghost")).toBe(false);
    expect(prismaMock.submission.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            {
              assignment: { lesson: { module: { course: {} } } }, // admin scope
            },
          ]),
        }),
      }),
    );
  });
});

describe("hasTeacherCourses", () => {
  it("trả về true khi có ít nhất 1 khoá", async () => {
    prismaMock.course.count.mockResolvedValue(1);
    expect(await hasTeacherCourses(teacher)).toBe(true);
    expect(prismaMock.course.count).toHaveBeenCalledWith({ where: teacherCourseScope(teacher) });
  });

  it("trả về false khi không có khoá nào", async () => {
    prismaMock.course.count.mockResolvedValue(0);
    expect(await hasTeacherCourses(teacher)).toBe(false);
    expect(prismaMock.course.count).toHaveBeenCalledWith({ where: teacherCourseScope(teacher) });
  });
});

describe("getSubmittedLessonsQueue", () => {
  it("không tính lại phạm vi khi caller truyền sẵn scope", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([]);
    const scope = { userId: { in: ["u-custom"] } };
    const res = await getSubmittedLessonsQueue(teacher, { scope });
    expect(res).toEqual([]);
    expect(prismaMock.submission.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "SUBMITTED",
          AND: [
            scope,
            { assignment: { lesson: { module: { course: teacherCourseScope(teacher) } } } },
          ],
        }),
      }),
    );
    expect(mockedGetManagedMemberIds).not.toHaveBeenCalled();
  });
  it("trả về mảng rỗng khi không có học sinh managed", async () => {
    mockedGetManagedMemberIds.mockResolvedValueOnce([]);
    const res = await getSubmittedLessonsQueue(teacher);
    expect(res).toEqual([]);
  });

  it("gom các bài nộp SUBMITTED theo bài học, sắp xếp cũ nhất lên đầu và giới hạn take", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([
      {
        assignmentId: "a1",
        _count: { _all: 3 },
        _min: { submittedAt: new Date("2026-11-02T10:00:00Z") },
      },
      {
        assignmentId: "a2",
        _count: { _all: 1 },
        _min: { submittedAt: new Date("2026-11-01T08:00:00Z") },
      },
      {
        assignmentId: "a3",
        _count: { _all: 5 },
        _min: { submittedAt: new Date("2026-11-03T12:00:00Z") },
      },
    ]);
    prismaMock.assignment.findMany.mockResolvedValue([
      {
        id: "a2",
        lesson: { id: "l2", title: "Bài 2", module: { course: { id: "c1", title: "Khoá 1" } } },
      },
      {
        id: "a1",
        lesson: { id: "l1", title: "Bài 1", module: { course: { id: "c1", title: "Khoá 1" } } },
      },
    ]);

    const res = await getSubmittedLessonsQueue(teacher, { take: 2 });

    expect(prismaMock.submission.groupBy).toHaveBeenCalledWith({
      by: ["assignmentId"],
      where: {
        status: "SUBMITTED",
        AND: [
          {
            OR: [
              { userId: { in: ["u1"] }, assignment: { lesson: { module: { courseId: "c1" } } } },
            ],
          },
          { assignment: { lesson: { module: { course: teacherCourseScope(teacher) } } } },
        ],
      },
      _count: { _all: true },
      _min: { submittedAt: true },
    });

    expect(res).toHaveLength(2);
    expect(res[0]).toEqual({
      lessonId: "l2",
      lessonTitle: "Bài 2",
      courseId: "c1",
      courseTitle: "Khoá 1",
      count: 1,
      oldestSubmittedAt: new Date("2026-11-01T08:00:00Z"),
    });
    expect(res[1]).toEqual({
      lessonId: "l1",
      lessonTitle: "Bài 1",
      courseId: "c1",
      courseTitle: "Khoá 1",
      count: 3,
      oldestSubmittedAt: new Date("2026-11-02T10:00:00Z"),
    });
  });
});

describe("getCourseLessonStats", () => {
  it("maps gradebook cells: QUIZ ungraded=0, ASSIGNMENT ungraded counts SUBMITTED/RETURNED", async () => {
    mockedBuildGradebook.mockResolvedValue({
      items: [
        { lessonId: "lq", assignmentId: null, title: "Quiz", type: "QUIZ", max: 100 },
        { lessonId: "la", assignmentId: "as1", title: "Essay", type: "ASSIGNMENT", max: 20 },
      ],
      totalStudents: 2,
      students: [
        {
          user: { id: "u1", name: "A", email: "a@x", image: null },
          cells: {
            lq: { score: 80, integrity: { risk: "high", awayCount: 1, copyCount: 0 } },
            la: { score: null, status: "SUBMITTED" },
          },
        },
        {
          user: { id: "u2", name: "B", email: "b@x", image: null },
          cells: {
            lq: { score: 40 },
            la: { score: 10, status: "GRADED" },
          },
        },
      ],
    });
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "lq",
        module: { title: "M1" },
        assignment: null,
      },
      {
        id: "la",
        module: { title: "M2" },
        assignment: {
          dueAt: new Date("2099-01-01"), // not overdue → missing null
          questions: [{ id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 10 }],
        },
      },
    ]);

    const stats = await getCourseLessonStats("c1");

    expect(stats).toHaveLength(2);
    expect(stats[0]).toMatchObject({
      lessonId: "lq",
      type: "QUIZ",
      ungraded: 0,
      submitted: 2,
      highRisk: 1,
      avgPercent: 60, // (80+40)/2
      missing: null,
      questionCount: 0,
      moduleTitle: "M1",
    });
    expect(stats[1]).toMatchObject({
      lessonId: "la",
      type: "ASSIGNMENT",
      ungraded: 1,
      submitted: 2, // SUBMITTED counts as submitted even without score
      missing: null,
      questionCount: 1,
      avgPercent: 50, // only u2 scored 10/20
    });
  });

  it("overdue missing is clamped ≥0 and null when dueAt absent", async () => {
    mockedBuildGradebook.mockResolvedValue({
      items: [
        { lessonId: "l1", assignmentId: "a1", title: "HW", type: "ASSIGNMENT", max: 10 },
        { lessonId: "l2", assignmentId: "a2", title: "Open", type: "ASSIGNMENT", max: 10 },
      ],
      totalStudents: 2,
      students: [
        {
          user: { id: "u1", name: "A", email: "a", image: null },
          cells: { l1: { score: 5, status: "GRADED" }, l2: {} },
        },
        {
          user: { id: "u2", name: "B", email: "b", image: null },
          cells: { l1: { score: 5, status: "GRADED" }, l2: {} },
        },
      ],
    });
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "l1",
        module: { title: "M" },
        // More submitted than totalStudents after someone left — clamp to 0.
        assignment: { dueAt: new Date("2020-01-01"), questions: null },
      },
      {
        id: "l2",
        module: { title: "M" },
        assignment: { dueAt: null, questions: null },
      },
    ]);

    const stats = await getCourseLessonStats("c1");

    expect(stats[0]?.missing).toBe(0); // 2 students - 2 submitted
    expect(stats[1]?.missing).toBeNull();
  });

  it("avgPercent is null when no scored cells; moduleTitle falls back to empty string", async () => {
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "lx", assignmentId: null, title: "Orphan", type: "QUIZ", max: 100 }],
      totalStudents: 1,
      students: [
        {
          user: { id: "u1", name: "A", email: "a", image: null },
          cells: { lx: { score: null } },
        },
      ],
    });
    prismaMock.lesson.findMany.mockResolvedValue([]); // meta missing

    const [row] = await getCourseLessonStats("c1");
    expect(row).toMatchObject({ avgPercent: null, moduleTitle: "", highRisk: 0 });
  });

  it("highRisk bỏ qua cảnh báo đã xem lại: 2 ô rủi ro cao, 1 ô đã xem ⇒ highRisk = 1", async () => {
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "lq", assignmentId: null, title: "Quiz", type: "QUIZ", max: 100 }],
      totalStudents: 2,
      students: [
        {
          user: { id: "u1", name: "A", email: "a@x", image: null },
          cells: {
            lq: {
              score: 70,
              integrity: { risk: "high", awayCount: 1, copyCount: 0 },
              integrityReviewedAt: new Date("2026-01-02T00:00:00Z"),
            },
          },
        },
        {
          user: { id: "u2", name: "B", email: "b@x", image: null },
          cells: {
            lq: { score: 50, integrity: { risk: "high", awayCount: 0, copyCount: 2 } },
          },
        },
      ],
    });
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "lq", module: { title: "M" }, assignment: null },
    ]);

    const [stat] = await getCourseLessonStats("c1");

    expect(stat.highRisk).toBe(1);
  });
});

describe("getStudentDetail", () => {
  it("returns null when the student is not enrolled in the course", async () => {
    prismaMock.enrollment.findFirst.mockResolvedValue(null);
    prismaMock.classMembership.findFirst.mockResolvedValue(null);
    expect(await getStudentDetail("c1", "u1")).toBeNull();
    expect(mockedBuildGradebook).not.toHaveBeenCalled();
  });

  it("maps statuses: SUBMITTED/RETURNED/GRADED/MISSING/LOCKED and falls name back to email", async () => {
    const past = new Date("2020-01-01");
    const future = new Date("2099-01-01");
    prismaMock.enrollment.findFirst.mockResolvedValue({
      enrolledAt: new Date("2026-01-01"),
      user: { id: "u1", name: "   ", email: "stu@x.com", image: null },
    });
    // Called twice in parallel (getStudentDetail + getCourseLessonStats) — same payload.
    mockedBuildGradebook.mockResolvedValue({
      items: [
        { lessonId: "s", assignmentId: "a", title: "Sub", type: "ASSIGNMENT", max: 10 },
        { lessonId: "r", assignmentId: "a", title: "Ret", type: "ASSIGNMENT", max: 10 },
        { lessonId: "g", assignmentId: null, title: "Quiz", type: "QUIZ", max: 100 },
        { lessonId: "m", assignmentId: "a", title: "Miss", type: "ASSIGNMENT", max: 10 },
        { lessonId: "k", assignmentId: "a", title: "Lock", type: "ASSIGNMENT", max: 10 },
      ],
      totalStudents: 1,
      students: [
        {
          user: { id: "u1", name: " ", email: "stu@x.com", image: null },
          cells: {
            s: { score: null, status: "SUBMITTED" },
            r: { score: null, status: "RETURNED" },
            g: { score: 90 },
          },
        },
      ],
    });
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "s", module: { title: "M" }, assignment: { dueAt: past, questions: null } },
      { id: "r", module: { title: "M" }, assignment: { dueAt: past, questions: null } },
      { id: "g", module: { title: "M" }, assignment: null },
      { id: "m", module: { title: "M" }, assignment: { dueAt: past, questions: null } },
      { id: "k", module: { title: "M" }, assignment: { dueAt: future, questions: null } },
    ]);
    prismaMock.module.findMany.mockResolvedValue([
      {
        id: "mod1",
        title: "Done mod",
        passwordHash: null,
        availableFrom: null,
        availableUntil: null,
        lessons: [{ id: "l-done" }],
      },
      {
        id: "mod2",
        title: "Current mod",
        passwordHash: "x",
        availableFrom: null,
        availableUntil: null,
        lessons: [{ id: "l-cur" }],
      },
      {
        id: "mod3",
        title: "Ahead empty",
        passwordHash: null,
        availableFrom: future,
        availableUntil: null,
        lessons: [],
      },
    ]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([{ lessonId: "l-done" }]);

    const detail = await getStudentDetail("c1", "u1");

    expect(detail).not.toBeNull();
    expect(detail!.user.name).toBe("stu@x.com");
    expect(detail!.items.map((i) => i.status)).toEqual([
      "SUBMITTED",
      "RETURNED",
      "GRADED",
      "MISSING",
      "LOCKED",
    ]);
    expect(detail!.pendingForTeacher).toBe(2);
    expect(detail!.overdueMissing).toBe(1);
    expect(detail!.avgPercent).toBe(90);
    expect(detail!.completed).toBe(1);
    expect(detail!.modules).toEqual([
      expect.objectContaining({
        moduleId: "mod1",
        state: "DONE",
        locked: false,
        completedLessons: 1,
      }),
      expect.objectContaining({
        moduleId: "mod2",
        state: "CURRENT",
        locked: true,
        completedLessons: 0,
      }),
      expect.objectContaining({
        moduleId: "mod3",
        state: "AHEAD",
        locked: true,
        totalLessons: 0,
      }),
    ]);
    // Empty module (0 lessons) must NOT be DONE even though completed===total.
    expect(detail!.modules[2]?.state).not.toBe("DONE");
  });

  it("avgPercent is null when the student has no scored items", async () => {
    prismaMock.enrollment.findFirst.mockResolvedValue({
      enrolledAt: new Date(),
      user: { id: "u1", name: "Ann", email: "a@x", image: "/a.png" },
    });
    const emptyGb = {
      items: [{ lessonId: "l1", assignmentId: null, title: "Q", type: "QUIZ" as const, max: 100 }],
      totalStudents: 1,
      students: [
        {
          user: { id: "u1", name: "Ann", email: "a@x", image: "/a.png" },
          cells: {},
        },
      ],
    };
    mockedBuildGradebook.mockResolvedValue(emptyGb);
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", module: { title: "M" }, assignment: null },
    ]);
    prismaMock.module.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);

    const detail = await getStudentDetail("c1", "u1");
    expect(detail?.avgPercent).toBeNull();
    expect(detail?.user.name).toBe("Ann");
  });

  it("P3-2: hạn và khoá của lớp quyết định MISSING và locked", async () => {
    const past = new Date("2020-01-01");
    const future = new Date("2099-01-01");
    prismaMock.enrollment.findFirst.mockResolvedValue({
      enrolledAt: new Date("2026-01-01"),
      classId: "clsA",
      class: { kind: "MANAGED" },
      user: { id: "u1", name: "Ann", email: "a@x", image: null },
    });
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "l1", assignmentId: "a1", title: "HW", type: "ASSIGNMENT", max: 10 }],
      totalStudents: 1,
      students: [{ user: { id: "u1", name: "Ann", email: "a@x", image: null }, cells: {} }],
    });
    prismaMock.lesson.findMany.mockResolvedValue([
      { id: "l1", module: { title: "M" }, assignment: { dueAt: future, questions: null } },
    ]);
    prismaMock.module.findMany.mockResolvedValue([
      {
        id: "m1",
        title: "M",
        passwordHash: null,
        availableFrom: future,
        availableUntil: null,
        lessons: [{ id: "l1" }],
      },
    ]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    vi.mocked(loadClassOverrides).mockResolvedValue(
      new Map([
        [
          "l1",
          {
            windowSet: false,
            availableFrom: null,
            availableUntil: null,
            dueSet: true,
            dueAt: past,
            passwordSet: false,
            passwordHash: null,
          },
        ],
        [
          "m1",
          {
            windowSet: true,
            availableFrom: null,
            availableUntil: null,
            dueSet: false,
            dueAt: null,
            passwordSet: false,
            passwordHash: null,
          },
        ],
      ]),
    );
    const detail = await getStudentDetail("c1", "u1");
    expect(detail!.items[0].status).toBe("MISSING");
    expect(detail!.modules[0].locked).toBe(false);
  });

  it("không còn ghi danh nhưng còn thành viên lớp ⇒ giữ hồ sơ", async () => {
    prismaMock.enrollment.findFirst.mockResolvedValue(null);
    prismaMock.classMembership.findFirst.mockResolvedValue({
      classId: "k1",
      joinedAt: new Date("2026-02-01"),
    });
    prismaMock.user.findUnique.mockResolvedValue({
      id: "u1",
      name: "Hs",
      email: "hs@x.com",
      image: null,
    });
    prismaMock.class.findUnique.mockResolvedValue({ kind: "MANAGED" });
    mockedBuildGradebook.mockResolvedValue({ items: [], students: [], totalStudents: 0 });
    prismaMock.lesson.findMany.mockResolvedValue([]);
    prismaMock.module.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);

    const detail = await getStudentDetail("c1", "u1");

    expect(detail).not.toBeNull();
    expect(detail!.leftCourse).toBe(true);
    expect(detail!.enrolledAt).toEqual(new Date("2026-02-01"));
    expect(mockedBuildGradebook).toHaveBeenCalledWith("c1", {
      classId: "k1",
      userIds: ["u1"],
      keepLeft: true,
    });
    expect(loadClassOverrides).toHaveBeenCalledWith("k1");
  });

  it("còn ghi danh ⇒ leftCourse false", async () => {
    prismaMock.enrollment.findFirst.mockResolvedValue({
      enrolledAt: new Date("2026-01-01"),
      classId: null,
      class: null,
      user: { id: "u1", name: "Ann", email: "a@x", image: null },
    });
    mockedBuildGradebook.mockResolvedValue({ items: [], students: [], totalStudents: 0 });
    prismaMock.lesson.findMany.mockResolvedValue([]);
    prismaMock.module.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);

    const detail = await getStudentDetail("c1", "u1");

    expect(detail?.leftCourse).toBe(false);
  });
});

describe("getAttentionItems — quá hạn theo lớp (P3-5)", () => {
  const assignment = (over: Record<string, unknown> = {}) => ({
    id: "a1",
    dueAt: new Date("2999-01-01"),
    lesson: {
      id: "l1",
      title: "HW",
      module: { course: { id: "c1", title: "C" } },
      classOverrides: [] as { classId: string; dueAt: Date | null }[],
    },
    ...over,
  });

  beforeEach(() => {
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.class.findMany.mockResolvedValue([
      { id: "clsA", courseId: "c1", status: "ACTIVE" },
      { id: "clsB", courseId: "c1", status: "ACTIVE" },
    ]);
    mockedGetClassMemberIds.mockImplementation(async (id: string) =>
      id === "clsA" ? ["u1", "u2"] : ["u3", "u4", "u5"],
    );
    prismaMock.submission.count.mockResolvedValue(0);
  });

  it("chỉ lớp có hạn ĐÃ qua mới bị tính (lớp A rút hạn, lớp B theo khoá còn hạn)", async () => {
    const pastA = new Date("2020-01-01");
    const base = assignment();
    prismaMock.assignment.findMany.mockResolvedValue([
      assignment({
        lesson: { ...base.lesson, classOverrides: [{ classId: "clsA", dueAt: pastA }] },
      }),
    ]);
    const items = await getAttentionItems(teacher);
    expect(items).toEqual([
      expect.objectContaining({ kind: "OVERDUE", count: 2, totalStudents: 2, dueAt: pastA }),
    ]);
  });

  it("lớp bỏ hạn (dueAt null) không bao giờ quá hạn dù khoá đã quá", async () => {
    const base = assignment();
    prismaMock.assignment.findMany.mockResolvedValue([
      assignment({
        dueAt: new Date("2020-01-01"),
        lesson: { ...base.lesson, classOverrides: [{ classId: "clsA", dueAt: null }] },
      }),
    ]);
    const items = await getAttentionItems(teacher);
    expect(items[0]).toMatchObject({ count: 3, totalStudents: 3 });
  });

  it("một học sinh có ở hai lớp (lớp cũ ENDED + lớp mới) chỉ bị đếm MỘT lần", async () => {
    prismaMock.class.findMany.mockResolvedValue([
      { id: "clsOld", courseId: "c1", status: "ENDED" },
      { id: "clsA", courseId: "c1", status: "ACTIVE" },
    ]);
    mockedGetClassMemberIds.mockImplementation(async (id: string) =>
      id === "clsA" ? ["u1"] : ["u1", "u9"],
    );
    prismaMock.assignment.findMany.mockResolvedValue([
      assignment({ dueAt: new Date("2020-01-01") }),
    ]);
    const items = await getAttentionItems(teacher);
    expect(items[0]).toMatchObject({ totalStudents: 2 });
  });
});

describe("getCourseLessonStats — hạn của lớp đang xem", () => {
  it("dùng hạn của lớp thay cho hạn khoá khi có classId", async () => {
    const classDue = new Date("2020-01-01");
    mockedBuildGradebook.mockResolvedValue({
      items: [{ lessonId: "l1", assignmentId: "a1", title: "HW", type: "ASSIGNMENT", max: 10 }],
      students: [],
      totalStudents: 0,
    } as never);
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "l1",
        module: { title: "M" },
        assignment: { dueAt: new Date("2999-01-01"), questions: null },
      },
    ]);
    vi.mocked(loadClassOverrides).mockResolvedValue(
      new Map([
        [
          "l1",
          {
            windowSet: false,
            availableFrom: null,
            availableUntil: null,
            dueSet: true,
            dueAt: classDue,
            passwordSet: false,
            passwordHash: null,
          },
        ],
      ]),
    );
    const [stat] = await getCourseLessonStats("c1", { classId: "clsA" });
    expect(stat.dueAt).toEqual(classDue);
    expect(stat.missing).toBe(0);
  });
});

describe("getOverdueStudentsForLesson", () => {
  const teacher = { id: "t1", role: "teacher" };
  const now = new Date("2026-11-03T12:00:00Z");
  const pastDue = new Date("2026-11-01T00:00:00Z");
  const futureDue = new Date("2026-11-10T00:00:00Z");

  it("chỉ thành viên MANAGED ACTIVE quá hạn theo resolveDueAt của lớp mình", async () => {
    prismaMock.assignment.findFirst.mockResolvedValue({
      id: "a1",
      dueAt: pastDue,
      lesson: {
        id: "l1",
        module: { courseId: "c1" },
        classOverrides: [{ classId: "clsB", dueAt: futureDue }],
      },
    });

    prismaMock.class.findMany.mockResolvedValue([
      { id: "clsA", courseId: "c1", status: "ACTIVE" },
      { id: "clsB", courseId: "c1", status: "ACTIVE" },
    ]);

    mockedGetClassMemberIds.mockImplementation(async (id: string) => {
      if (id === "clsA") return ["u1", "u2"];
      if (id === "clsB") return ["u3"];
      return [];
    });

    // u1 đã nộp; u2 chưa nộp
    prismaMock.submission.findMany.mockResolvedValue([{ userId: "u1" }]);
    prismaMock.user.findMany.mockResolvedValue([{ id: "u2", name: "Nguyễn Văn B" }]);

    const res = await getOverdueStudentsForLesson(teacher, "l1", now);

    expect(res).toEqual([{ userId: "u2", name: "Nguyễn Văn B", dueAt: pastDue }]);
  });

  it("học sinh lớp OPEN không có trong danh sách", async () => {
    prismaMock.assignment.findFirst.mockResolvedValue({
      id: "a1",
      dueAt: pastDue,
      lesson: {
        id: "l1",
        module: { courseId: "c1" },
        classOverrides: [],
      },
    });
    prismaMock.class.findMany.mockResolvedValue([]);

    const res = await getOverdueStudentsForLesson(teacher, "l1", now);
    expect(res).toEqual([]);
  });

  it("học sinh chỉ thuộc lớp ENDED, quá hạn, chưa nộp ⇒ không có trong danh sách", async () => {
    prismaMock.assignment.findFirst.mockResolvedValue({
      id: "a1",
      dueAt: pastDue,
      lesson: {
        id: "l1",
        module: { courseId: "c1" },
        classOverrides: [],
      },
    });
    // Prisma query uses where: { status: "ACTIVE" } so clsEnded is not returned
    prismaMock.class.findMany.mockImplementation(async (args) => {
      if (args?.where?.status === "ACTIVE") return [];
      return [{ id: "clsEnded", courseId: "c1", status: "ENDED" }];
    });
    mockedGetClassMemberIds.mockImplementation(async (id: string) => {
      if (id === "clsEnded") return ["u-ended"];
      return [];
    });
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.user.findMany.mockResolvedValue([{ id: "u-ended", name: "Học sinh lớp cũ" }]);

    const res = await getOverdueStudentsForLesson(teacher, "l1", now);
    expect(res).toEqual([]);
    expect(prismaMock.class.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ courseId: "c1", kind: "MANAGED", status: "ACTIVE" }),
      }),
    );
  });

  it("học sinh cùng lúc ở lớp ENDED và lớp ACTIVE ⇒ có, với hạn của lớp ACTIVE", async () => {
    const activeDue = new Date("2026-11-02T00:00:00Z");
    const endedDue = new Date("2026-10-20T00:00:00Z");

    prismaMock.assignment.findFirst.mockResolvedValue({
      id: "a1",
      dueAt: pastDue,
      lesson: {
        id: "l1",
        module: { courseId: "c1" },
        classOverrides: [
          { classId: "clsEnded", dueAt: endedDue },
          { classId: "clsActive", dueAt: activeDue },
        ],
      },
    });
    prismaMock.class.findMany.mockImplementation(async (args) => {
      if (args?.where?.status === "ACTIVE") {
        return [{ id: "clsActive", courseId: "c1", status: "ACTIVE" }];
      }
      return [
        { id: "clsEnded", courseId: "c1", status: "ENDED" },
        { id: "clsActive", courseId: "c1", status: "ACTIVE" },
      ];
    });
    mockedGetClassMemberIds.mockImplementation(async (id: string) => {
      if (id === "clsEnded") return ["u-both"];
      if (id === "clsActive") return ["u-both"];
      return [];
    });
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.user.findMany.mockResolvedValue([{ id: "u-both", name: "Học sinh cả hai lớp" }]);

    const res = await getOverdueStudentsForLesson(teacher, "l1", now);
    expect(res).toEqual([{ userId: "u-both", name: "Học sinh cả hai lớp", dueAt: activeDue }]);
    expect(prismaMock.class.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ courseId: "c1", kind: "MANAGED", status: "ACTIVE" }),
      }),
    );
  });
});

describe("managedSubmissionScope (D-441)", () => {
  it("mỗi khoá một nhánh — không gộp phẳng thành viên các khoá", async () => {
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }, { id: "c2" }]);
    mockedGetManagedMemberIds.mockImplementation(async (id: string) =>
      id === "c1" ? ["u1"] : ["u2"],
    );

    const scope = await managedSubmissionScope(teacher);

    expect(scope).toEqual({
      OR: [
        { userId: { in: ["u1"] }, assignment: { lesson: { module: { courseId: "c1" } } } },
        { userId: { in: ["u2"] }, assignment: { lesson: { module: { courseId: "c2" } } } },
      ],
    });
  });

  it("bỏ khoá không có thành viên MANAGED; tất cả rỗng ⇒ null", async () => {
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }, { id: "c2" }]);
    mockedGetManagedMemberIds.mockImplementation(async (id: string) => (id === "c1" ? [] : ["u2"]));

    expect(await managedSubmissionScope(teacher)).toEqual({
      OR: [{ userId: { in: ["u2"] }, assignment: { lesson: { module: { courseId: "c2" } } } }],
    });

    mockedGetManagedMemberIds.mockResolvedValue([]);
    expect(await managedSubmissionScope(teacher)).toBeNull();
  });
});

describe("hàng đợi chấm — phạm vi ghép cặp (khoá, học sinh) (D-441)", () => {
  const pairedScope = {
    OR: [
      { userId: { in: ["u1"] }, assignment: { lesson: { module: { courseId: "c1" } } } },
      { userId: { in: ["u2"] }, assignment: { lesson: { module: { courseId: "c2" } } } },
    ],
  };

  beforeEach(() => {
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }, { id: "c2" }]);
    mockedGetManagedMemberIds.mockImplementation(async (id: string) =>
      id === "c1" ? ["u1"] : ["u2"],
    );
  });

  it("getGradingQueueCounts: where của groupBy mang đúng cặp, không gộp phẳng", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([]);

    await getGradingQueueCounts(teacher);

    const call = prismaMock.submission.groupBy.mock.calls[0][0] as unknown as {
      where: { AND: { OR?: { userId: { in: string[] } }[] }[] };
    };
    expect(call.where.AND[0]).toEqual(pairedScope);
    const branches = call.where.AND[0].OR ?? [];
    expect(branches.map((b) => b.userId.in)).toEqual([["u1"], ["u2"]]);
  });

  it("getSubmittedLessonsQueue và getGradingQueue cũng dùng cặp (khoá, học sinh)", async () => {
    prismaMock.submission.groupBy.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);

    await getSubmittedLessonsQueue(teacher);
    expect(prismaMock.submission.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ AND: [pairedScope, expect.anything()] }),
      }),
    );

    await getGradingQueue(teacher);
    expect(prismaMock.submission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ AND: [pairedScope, expect.anything()] }),
      }),
    );
  });

  it("phạm vi rỗng ⇒ trả [] mà không truy vấn submission", async () => {
    mockedGetManagedMemberIds.mockResolvedValue([]);

    expect(await getGradingQueue(teacher)).toEqual([]);
    expect(await getSubmittedLessonsQueue(teacher)).toEqual([]);
    expect(await getGradingQueueCounts(teacher)).toEqual({
      submitted: 0,
      returned: 0,
      total: 0,
    });
    expect(prismaMock.submission.findMany).not.toHaveBeenCalled();
    expect(prismaMock.submission.groupBy).not.toHaveBeenCalled();
  });
});

describe("getAttentionItems — lọc nhiễu (D-439, D-441)", () => {
  it("chỉ hỏi lớp MANAGED ACTIVE khi tính quá hạn", async () => {
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([
      {
        id: "a1",
        dueAt: new Date("2020-01-01"),
        lesson: {
          id: "l1",
          title: "HW",
          module: { course: { id: "c1", title: "C" } },
          classOverrides: [],
        },
      },
    ]);

    await getAttentionItems(teacher);

    expect(prismaMock.class.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { courseId: { in: ["c1"] }, kind: "MANAGED", status: "ACTIVE" },
      }),
    );
  });

  it("bỏ qua cảnh báo liêm chính đã được xem lại", async () => {
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([]);

    await getAttentionItems(teacher);

    expect(prismaMock.quizAttempt.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ integrityReviewedAt: null }),
      }),
    );
  });
});
