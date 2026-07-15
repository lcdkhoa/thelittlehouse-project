import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));

import { buildGradebook, Gradebook, getGradebookItems, gradebookToCsv } from "./gradebook";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("getGradebookItems", () => {
  it("orders items by module → section → lesson and maps the max value", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "l2",
        title: "Quiz 2",
        type: "QUIZ",
        sortOrder: 1,
        module: { sortOrder: 1 },
        section: null,
        assignment: null,
      },
      {
        id: "l1",
        title: "Assignment 1",
        type: "ASSIGNMENT",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: { id: "a1", maxPoints: 20 },
      },
    ]);

    const items = await getGradebookItems("c1");
    expect(items.map((i) => i.lessonId)).toEqual(["l1", "l2"]);
    expect(items[0]).toMatchObject({ type: "ASSIGNMENT", assignmentId: "a1", max: 20 });
    expect(items[1]).toMatchObject({ type: "QUIZ", max: 100 });
  });

  it("breaks a same-module tie by section sortOrder, sectionless lessons sorting first", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "in-section",
        title: "In a section",
        type: "QUIZ",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: { sortOrder: 0 },
        assignment: null,
      },
      {
        id: "no-section",
        title: "No section",
        type: "QUIZ",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: null,
      },
    ]);
    const items = await getGradebookItems("c1");
    // section?.sortOrder ?? -1 → a sectionless lesson (-1) sorts before section 0.
    expect(items.map((i) => i.lessonId)).toEqual(["no-section", "in-section"]);
  });

  it("defaults an ASSIGNMENT lesson's max to 100 when its assignment config is missing", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "la",
        title: "Unconfigured assignment",
        type: "ASSIGNMENT",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: null,
      },
    ]);
    const items = await getGradebookItems("c1");
    expect(items[0]).toMatchObject({ assignmentId: null, max: 100 });
  });
});

describe("buildGradebook", () => {
  it("assembles the students × items matrix from quiz + assignment scores", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "lq",
        title: "Quiz",
        type: "QUIZ",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: null,
      },
      {
        id: "la",
        title: "Assignment",
        type: "ASSIGNMENT",
        sortOrder: 1,
        module: { sortOrder: 0 },
        section: null,
        assignment: { id: "a1", maxPoints: 50 },
      },
    ]);
    prismaMock.enrollment.count.mockResolvedValue(1);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { user: { id: "u1", name: "Alice", email: "a@x.com", image: null } },
    ]);
    prismaMock.quizAttempt.groupBy.mockResolvedValue([
      { userId: "u1", lessonId: "lq", _max: { score: 80 } },
    ]);
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([
      { userId: "u1", assignmentId: "a1", grade: 45, status: "GRADED" },
    ]);

    const gb = await buildGradebook("c1");
    expect(gb.totalStudents).toBe(1);
    const row = gb.students[0];
    // A non-proctored quiz carries no report.
    expect(row.cells.lq).toEqual({ score: 80, integrity: null, questionTimes: null });
    expect(row.cells.la).toEqual({ score: 45, status: "GRADED" });
  });

  it("returns empty cells when there are no graded items", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);
    prismaMock.enrollment.count.mockResolvedValue(2);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { user: { id: "u1", name: "Alice", email: "a@x.com", image: null } },
    ]);

    const gb = await buildGradebook("c1");
    expect(gb.items).toEqual([]);
    expect(gb.students[0].cells).toEqual({});
  });

  it("returns no student rows but the real totalStudents when the page has no enrolled students", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "lq",
        title: "Quiz",
        type: "QUIZ",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: null,
      },
    ]);
    prismaMock.enrollment.count.mockResolvedValue(5); // total is unaffected by the page filter
    prismaMock.enrollment.findMany.mockResolvedValue([]); // this page/userIds slice is empty

    const gb = await buildGradebook("c1", { skip: 100, take: 20 });
    expect(gb.totalStudents).toBe(5);
    expect(gb.students).toEqual([]);
    // Short-circuits before touching quizAttempt/submission at all.
    expect(prismaMock.quizAttempt.groupBy).not.toHaveBeenCalled();
  });

  it("skips the quizAttempt queries entirely for an assignment-only course", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "la",
        title: "Assignment",
        type: "ASSIGNMENT",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: { id: "a1", maxPoints: 50 },
      },
    ]);
    prismaMock.enrollment.count.mockResolvedValue(1);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { user: { id: "u1", name: "Alice", email: "a@x.com", image: null } },
    ]);
    prismaMock.submission.findMany.mockResolvedValue([
      { userId: "u1", assignmentId: "a1", grade: 40, status: "GRADED" },
    ]);

    const gb = await buildGradebook("c1");
    expect(prismaMock.quizAttempt.groupBy).not.toHaveBeenCalled();
    expect(prismaMock.quizAttempt.findMany).not.toHaveBeenCalled();
    expect(gb.students[0].cells.la).toEqual({ score: 40, status: "GRADED" });
  });

  it("skips the submission query entirely for a quiz-only course", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "lq",
        title: "Quiz",
        type: "QUIZ",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: null,
      },
    ]);
    prismaMock.enrollment.count.mockResolvedValue(1);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { user: { id: "u1", name: "Alice", email: "a@x.com", image: null } },
    ]);
    prismaMock.quizAttempt.groupBy.mockResolvedValue([]);
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);

    await buildGradebook("c1");
    expect(prismaMock.submission.findMany).not.toHaveBeenCalled();
  });

  it("scopes the query by userIds, skip, and take when given", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);
    prismaMock.enrollment.count.mockResolvedValue(3);
    prismaMock.enrollment.findMany.mockResolvedValue([]);

    await buildGradebook("c1", { userIds: ["u1", "u2"], skip: 10, take: 5 });

    expect(prismaMock.enrollment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { courseId: "c1", userId: { in: ["u1", "u2"] } },
        skip: 10,
        take: 5,
      }),
    );
  });

  it("blanks a QUIZ cell for a student with no attempt at all", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "lq",
        title: "Quiz",
        type: "QUIZ",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: null,
      },
    ]);
    prismaMock.enrollment.count.mockResolvedValue(1);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { user: { id: "u1", name: "Alice", email: "a@x.com", image: null } },
    ]);
    prismaMock.quizAttempt.groupBy.mockResolvedValue([]); // never attempted
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells.lq).toEqual({ score: null, integrity: null, questionTimes: null });
  });

  // ── Proctoring reports (D-182) ──
  function armProctoredCourse() {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "lq",
        title: "Quiz",
        type: "QUIZ",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: null,
      },
    ]);
    prismaMock.enrollment.count.mockResolvedValue(1);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { user: { id: "u1", name: "Alice", email: "a@x.com", image: null } },
    ]);
    prismaMock.quizAttempt.groupBy.mockResolvedValue([
      { userId: "u1", lessonId: "lq", _max: { score: 90 } },
    ]);
    prismaMock.submission.findMany.mockResolvedValue([]);
  }

  it("attaches the integrity report from the learner's LATEST graded attempt", async () => {
    armProctoredCourse();
    // The route orders newest-first, so the high-risk attempt comes back first even
    // though the learner's BEST score came from the earlier clean one.
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        userId: "u1",
        lessonId: "lq",
        integrity: { risk: "high", awayCount: 4, copyCount: 6 },
        questionTimes: { q1: 3_000 },
      },
      {
        userId: "u1",
        lessonId: "lq",
        integrity: { risk: "low", awayCount: 0, copyCount: 0 },
        questionTimes: { q1: 90_000 },
      },
    ]);

    const gb = await buildGradebook("c1");
    const cell = gb.students[0].cells.lq;
    expect(cell.integrity).toMatchObject({ risk: "high", awayCount: 4 });
    expect(cell.questionTimes).toEqual({ q1: 3_000 });
  });

  it("leaves integrity null for a non-proctored quiz", async () => {
    armProctoredCourse();
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1");
    const cell = gb.students[0].cells.lq;
    expect(cell.score).toBe(90);
    expect(cell.integrity).toBeNull();
    expect(cell.questionTimes).toBeNull();
  });
});

describe("gradebookToCsv", () => {
  const gb: Gradebook = {
    items: [
      { lessonId: "lq", assignmentId: null, title: "Quiz", type: "QUIZ", max: 100 },
      { lessonId: "la", assignmentId: "a1", title: "Task, A", type: "ASSIGNMENT", max: 50 },
    ],
    students: [
      {
        user: { id: "u1", name: "Alice", email: "a@x.com", image: null },
        cells: { lq: { score: 80 }, la: { score: null } },
      },
    ],
    totalStudents: 1,
  };

  it("renders a header + one row per student, blanking missing scores", () => {
    const csv = gradebookToCsv(gb);
    const [header, row] = csv.split("\n");
    expect(header).toBe('Student,Email,Quiz (/100),"Task, A (/50)"');
    expect(row).toBe("Alice,a@x.com,80,");
  });

  it("escapes values containing commas, quotes, or newlines", () => {
    const csv = gradebookToCsv({
      ...gb,
      students: [
        {
          user: { id: "u2", name: 'Bob "The" Builder', email: "b@x.com", image: null },
          cells: { lq: { score: 90 }, la: { score: 10 } },
        },
      ],
    });
    expect(csv.split("\n")[1]).toContain('"Bob ""The"" Builder"');
  });
});
