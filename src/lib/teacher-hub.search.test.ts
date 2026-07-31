import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * Tests for searchStudents — the cross-class "find a student by name/email" that
 * `/teach/students` used to be. D-283 folded that page into the classroom hub, and
 * this is the one capability the per-class Students tab does NOT have, so its role
 * scoping is what keeps a teacher from reading another teacher's roster.
 *
 * getCourseProgress is mocked: it is a separately-tested unit, and searchStudents'
 * own contract is "which enrollments, scoped how, batched per course".
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./course-progress", () => ({ getCourseProgress: vi.fn() }));

import { getCourseProgress } from "./course-progress";
import { searchStudents } from "./teacher-hub";

const mockedProgress = vi.mocked(getCourseProgress);

const teacher = { id: "t1", role: "teacher" };
const coTeacher = { id: "t2", role: "teacher" };
const admin = { id: "a1", role: "admin" };
const student = { id: "s1", role: "student" };

const TEACHER_SCOPE = {
  OR: [{ ownerId: "t1" }, { teachers: { some: { userId: "t1", status: "ACCEPTED" } } }],
};

function enrollment(over: Record<string, unknown> = {}) {
  return {
    lastLessonId: "l1",
    user: { id: "u1", name: "Hoa", email: "hoa@x.com", image: null },
    course: { id: "c1", title: "Khóa A" },
    ...over,
  };
}

function progress(byUser: Record<string, number>, totalLessons = 10) {
  return {
    totalLessons,
    lessonIds: [],
    totalStudents: Object.keys(byUser).length,
    byModule: [],
    byUser: new Map(Object.entries(byUser).map(([id, completed]) => [id, { completed }])),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  prismaMock.lesson.findMany.mockResolvedValue([{ id: "l1", title: "Bài 1" }]);
  mockedProgress.mockResolvedValue(progress({ u1: 4 }));
});

describe("searchStudents", () => {
  it("returns nothing and hits no query for a blank or whitespace-only needle", async () => {
    expect(await searchStudents(teacher, { q: "" })).toEqual([]);
    expect(await searchStudents(teacher, { q: "   " })).toEqual([]);
    expect(prismaMock.enrollment.findMany).not.toHaveBeenCalled();
  });

  it("matches on name OR email, case-insensitively, on the trimmed needle", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([enrollment()]);
    await searchStudents(teacher, { q: "  HoA  " });

    const where = prismaMock.enrollment.findMany.mock.calls[0][0].where;
    expect(where.user).toEqual({
      OR: [
        { name: { contains: "HoA", mode: "insensitive" } },
        { email: { contains: "HoA", mode: "insensitive" } },
      ],
    });
  });

  it("scopes a teacher to courses they own or co-teach with an ACCEPTED invite", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    await searchStudents(teacher, { q: "hoa" });
    expect(prismaMock.enrollment.findMany.mock.calls[0][0].where.course).toEqual(TEACHER_SCOPE);
  });

  it("scopes a co-teacher to their own id, not the course owner's", async () => {
    // A co-teacher searching must not inherit the owner's reach: the scope is
    // rebuilt from the ACTOR, so t2 sees only courses where t2 is owner/ACCEPTED.
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    await searchStudents(coTeacher, { q: "hoa" });
    expect(prismaMock.enrollment.findMany.mock.calls[0][0].where.course).toEqual({
      OR: [{ ownerId: "t2" }, { teachers: { some: { userId: "t2", status: "ACCEPTED" } } }],
    });
  });

  it("gives admin an unscoped search across every course", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    await searchStudents(admin, { q: "hoa" });
    expect(prismaMock.enrollment.findMany.mock.calls[0][0].where.course).toEqual({});
  });

  it("keeps the role scope when narrowing to one course — courseId is an AND, not a bypass", async () => {
    // Passing a courseId the actor does not manage must still return nothing,
    // otherwise the search box becomes an IDOR on any course id.
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    await searchStudents(teacher, { q: "hoa", courseId: "c-someone-else" });
    expect(prismaMock.enrollment.findMany.mock.calls[0][0].where.course).toEqual({
      ...TEACHER_SCOPE,
      id: "c-someone-else",
    });
  });

  it("gives a student role no reach at all beyond the teacher scope shape", async () => {
    // A student never reaches this helper through the UI, but the scope must not
    // degrade to {} (admin) for a non-admin role.
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    await searchStudents(student, { q: "hoa" });
    expect(prismaMock.enrollment.findMany.mock.calls[0][0].where.course).toEqual({
      OR: [{ ownerId: "s1" }, { teachers: { some: { userId: "s1", status: "ACCEPTED" } } }],
    });
  });

  it("returns newest enrollments first and caps the page at the given take", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    await searchStudents(teacher, { q: "hoa", take: 5 });
    const args = prismaMock.enrollment.findMany.mock.calls[0][0];
    expect(args.orderBy).toEqual({ enrolledAt: "desc" });
    expect(args.take).toBe(5);
  });

  it("defaults the page size to 20 when the caller passes none", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    await searchStudents(teacher, { q: "hoa" });
    expect(prismaMock.enrollment.findMany.mock.calls[0][0].take).toBe(20);
  });

  it("skips the progress and lesson-title round trips when nothing matched", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    expect(await searchStudents(teacher, { q: "nobody" })).toEqual([]);
    expect(mockedProgress).not.toHaveBeenCalled();
    expect(prismaMock.lesson.findMany).not.toHaveBeenCalled();
  });

  it("maps a hit to name/progress/current lesson", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([enrollment()]);
    const rows = await searchStudents(teacher, { q: "hoa" });
    expect(rows).toEqual([
      {
        userId: "u1",
        name: "Hoa",
        email: "hoa@x.com",
        image: null,
        courseId: "c1",
        courseTitle: "Khóa A",
        currentLesson: "Bài 1",
        completed: 4,
        totalLessons: 10,
      },
    ]);
  });

  it("falls the display name back to the email when the profile name is blank", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      enrollment({ user: { id: "u1", name: "   ", email: "hoa@x.com", image: null } }),
    ]);
    const [row] = await searchStudents(teacher, { q: "hoa" });
    expect(row.name).toBe("hoa@x.com");
  });

  it("reports no current lesson when the enrollment has none, or points at a stale lesson id", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      enrollment({ lastLessonId: null }),
      enrollment({
        lastLessonId: "deleted-lesson",
        user: { id: "u2", name: "B", email: "b@x.com", image: null },
      }),
    ]);
    mockedProgress.mockResolvedValue(progress({ u1: 4, u2: 1 }));
    const rows = await searchStudents(teacher, { q: "hoa" });
    expect(rows[0].currentLesson).toBeNull();
    // A lastLessonId whose lesson was since deleted must read as null, not crash.
    expect(rows[1].currentLesson).toBeNull();
  });

  it("computes progress once per course, only for the users in the result set", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([
      enrollment(),
      enrollment({ user: { id: "u2", name: "B", email: "b@x.com", image: null } }),
      enrollment({
        user: { id: "u3", name: "C", email: "c@x.com", image: null },
        course: { id: "c2", title: "Khóa B" },
      }),
    ]);
    mockedProgress.mockImplementation(async (cid: string) =>
      cid === "c1" ? progress({ u1: 4, u2: 2 }) : progress({ u3: 9 }, 9),
    );

    const rows = await searchStudents(teacher, { q: "x" });

    // Two courses in the result → two progress calls, each batched with only the
    // matched user ids (not the whole roster).
    expect(mockedProgress).toHaveBeenCalledTimes(2);
    expect(mockedProgress).toHaveBeenCalledWith("c1", ["u1", "u2"]);
    expect(mockedProgress).toHaveBeenCalledWith("c2", ["u3"]);
    expect(rows.map((r) => [r.userId, r.completed, r.totalLessons])).toEqual([
      ["u1", 4, 10],
      ["u2", 2, 10],
      ["u3", 9, 9],
    ]);
    // Lesson titles are fetched for every course in the result, in one query.
    expect(prismaMock.lesson.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { module: { courseId: { in: ["c1", "c2"] } } } }),
    );
  });

  it("reads zero progress for a matched student the progress map has no row for", async () => {
    prismaMock.enrollment.findMany.mockResolvedValue([enrollment()]);
    mockedProgress.mockResolvedValue(progress({}));
    const [row] = await searchStudents(teacher, { q: "hoa" });
    expect(row.completed).toBe(0);
  });
});
