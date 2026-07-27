import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./gradebook", () => ({
  buildGradebook: vi.fn(),
}));

import { buildGradebook } from "./gradebook";
import {
  getAttentionItems,
  getGradingQueue,
  getGradingQueueCounts,
  teacherCourseScope,
} from "./teacher-hub";

const mockedBuildGradebook = vi.mocked(buildGradebook);

const teacher = { id: "t1", role: "teacher" };
const admin = { id: "a1", role: "admin" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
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

  it("orders oldest submissions first and scopes by teacher course filter", async () => {
    prismaMock.submission.findMany.mockResolvedValue([]);

    await getGradingQueue(teacher, { courseId: "c1", take: 10, skip: 2 });

    expect(prismaMock.submission.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: { in: ["SUBMITTED", "RETURNED"] },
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
        orderBy: { submittedAt: "asc" },
        skip: 2,
        take: 10,
      }),
    );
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
          assignment: {
            lesson: {
              module: {
                course: expect.objectContaining({ id: "c1", OR: expect.any(Array) }),
              },
            },
          },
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
});

describe("getAttentionItems", () => {
  it("returns high-risk integrity warnings grouped per lesson", async () => {
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        userId: "u1",
        integrity: { risk: "high", awayCount: 2, copyCount: 1 },
        lesson: {
          id: "l1",
          title: "Midterm",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
      {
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

  it("returns overdue assignments with missing submission counts", async () => {
    const dueAt = new Date("2020-06-01T00:00:00Z");
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([
      {
        id: "a1",
        dueAt,
        _count: { submissions: 2 },
        lesson: {
          id: "l2",
          title: "Homework",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
    ]);
    prismaMock.enrollment.groupBy.mockResolvedValue([{ courseId: "c1", _count: { _all: 7 } }]);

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

  it("lists integrity items before overdue items sorted by due date", async () => {
    const olderDue = new Date("2020-01-01T00:00:00Z");
    const newerDue = new Date("2020-02-01T00:00:00Z");
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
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
        _count: { submissions: 0 },
        lesson: {
          id: "l-new",
          title: "New HW",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
      {
        id: "a-old",
        dueAt: olderDue,
        _count: { submissions: 0 },
        lesson: {
          id: "l-old",
          title: "Old HW",
          module: { course: { id: "c1", title: "Course 1" } },
        },
      },
    ]);
    prismaMock.enrollment.groupBy.mockResolvedValue([{ courseId: "c1", _count: { _all: 3 } }]);

    const items = await getAttentionItems(teacher);

    expect(items.map((i) => i.kind)).toEqual(["INTEGRITY", "OVERDUE", "OVERDUE"]);
    expect(items[1]?.lessonId).toBe("l-old");
    expect(items[2]?.lessonId).toBe("l-new");
  });
});
