import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./class-roster", () => ({
  getClassMemberIds: vi.fn(),
}));

import { getClassMemberIds } from "./class-roster";
import {
  buildGradebook,
  getClassPendingGrading,
  Gradebook,
  getGradebookItems,
  gradebookToCsv,
} from "./gradebook";
import { averageOnTen } from "@/utils/gradebook-score";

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
    prismaMock.question.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([
      { userId: "u1", assignmentId: "a1", grade: 45, status: "GRADED" },
    ]);

    const gb = await buildGradebook("c1");
    expect(gb.totalStudents).toBe(1);
    const row = gb.students[0];
    // A non-proctored quiz with no audio carries no report and an empty listen count.
    expect(row.cells.lq).toEqual({
      score: 80,
      integrity: null,
      questionTimes: null,
      integrityReviewedAt: null,
      integrityAttemptIds: [],
      audio: { limited: 0, exhausted: 0, exceeded: false },
    });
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
    prismaMock.question.findMany.mockResolvedValue([]);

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
    prismaMock.question.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells.lq).toEqual({
      score: null,
      integrity: null,
      questionTimes: null,
      integrityReviewedAt: null,
      integrityAttemptIds: [],
      audio: { limited: 0, exhausted: 0, exceeded: false },
    });
  });

  // ── Proctoring reports (D-182) ──
  function armProctoredCourse() {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "l1",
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
      { userId: "u1", lessonId: "l1", _max: { score: 90 } },
    ]);
    prismaMock.question.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);
  }

  it("attaches the integrity report from the learner's LATEST graded attempt", async () => {
    armProctoredCourse();
    // The route orders newest-first, so the high-risk attempt comes back first even
    // though the learner's BEST score came from the earlier clean one.
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        userId: "u1",
        lessonId: "l1",
        integrity: { risk: "high", awayCount: 4, copyCount: 6 },
        questionTimes: { q1: 3_000 },
      },
      {
        userId: "u1",
        lessonId: "l1",
        integrity: { risk: "low", awayCount: 0, copyCount: 0 },
        questionTimes: { q1: 90_000 },
      },
    ]);

    const gb = await buildGradebook("c1");
    const cell = gb.students[0].cells.l1;
    expect(cell.integrity).toMatchObject({ risk: "high", awayCount: 4 });
    expect(cell.questionTimes).toEqual({ q1: 3_000 });
  });

  it("leaves integrity null for a non-proctored quiz", async () => {
    armProctoredCourse();
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1");
    const cell = gb.students[0].cells.l1;
    expect(cell.score).toBe(90);
    expect(cell.integrity).toBeNull();
    expect(cell.questionTimes).toBeNull();
  });

  it("carries the review timestamp of the latest proctored attempt", async () => {
    armProctoredCourse();
    const reviewedAt = new Date("2026-11-09T03:00:00Z");
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        userId: "u1",
        lessonId: "l1",
        integrity: { risk: "high", awayCount: 2, copyCount: 1 },
        questionTimes: { q1: 3_000 },
        integrityReviewedAt: reviewedAt,
      },
      {
        userId: "u1",
        lessonId: "l1",
        integrity: { risk: "low", awayCount: 0, copyCount: 0 },
        questionTimes: { q1: 90_000 },
        integrityReviewedAt: null,
      },
    ]);
    // The stamp must describe the SAME sitting that supplied `integrity`.
    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells.l1.integrityReviewedAt).toEqual(reviewedAt);
  });

  it("collects the ids of every unreviewed attempt, not just the latest", async () => {
    armProctoredCourse();
    prismaMock.quizAttempt.findMany.mockResolvedValue([
      {
        id: "att-new",
        userId: "u1",
        lessonId: "l1",
        integrity: { risk: "high", awayCount: 2, copyCount: 1 },
        questionTimes: { q1: 3_000 },
        integrityReviewedAt: new Date("2026-11-09T03:00:00Z"),
      },
      {
        id: "att-old",
        userId: "u1",
        lessonId: "l1",
        integrity: { risk: "low", awayCount: 0, copyCount: 0 },
        questionTimes: { q1: 90_000 },
        integrityReviewedAt: null,
      },
    ]);

    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells.l1.integrityAttemptIds).toEqual(["att-old"]);
  });
});

// ── Audio listening aggregate (D-251) ──
describe("buildGradebook — audio listen aggregate", () => {
  /** One quiz lesson + one assignment lesson, one enrolled learner. */
  function armAudioCourse() {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "l-quiz",
        title: "Listening quiz",
        type: "QUIZ",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: null,
      },
      {
        id: "l-assign",
        title: "Essay",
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
    prismaMock.quizAttempt.groupBy.mockResolvedValue([]);
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);
  }

  it("counts the limited questions, the exhausted ones, and flags over-limit tries", async () => {
    armAudioCourse();
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", data: { audioMaxPlays: 3 }, quiz: { lessonId: "l-quiz" } },
      { id: "q2", data: { audioMaxPlays: 2 }, quiz: { lessonId: "l-quiz" } },
    ]);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([
      { userId: "u1", questionId: "q1", plays: 3 }, // exactly used up
      { userId: "u1", questionId: "q2", plays: 3 }, // kept trying past the budget
    ]);

    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-quiz"].audio).toEqual({
      limited: 2,
      exhausted: 2,
      exceeded: true,
    });
  });

  it("reports zero limited questions when no audio question has a budget", async () => {
    armAudioCourse();
    // An unlimited audio question writes no row and is not part of any count.
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", data: {}, quiz: { lessonId: "l-quiz" } },
    ]);

    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-quiz"].audio).toEqual({
      limited: 0,
      exhausted: 0,
      exceeded: false,
    });
    // No budgeted question ⇒ the counter query is skipped entirely.
    expect(prismaMock.quizAudioPlay.findMany).not.toHaveBeenCalled();
  });

  it("counts a question the learner never played as not exhausted", async () => {
    armAudioCourse();
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", data: { audioMaxPlays: 3 }, quiz: { lessonId: "l-quiz" } },
    ]);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-quiz"].audio).toEqual({
      limited: 1,
      exhausted: 0,
      exceeded: false,
    });
  });

  it("leaves the audio aggregate off an ASSIGNMENT cell", async () => {
    armAudioCourse();
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", data: { audioMaxPlays: 3 }, quiz: { lessonId: "l-quiz" } },
    ]);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-assign"].audio ?? null).toBeNull();
  });

  it("treats a question as exhausted when ANY attempt reached the budget", async () => {
    armAudioCourse();
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", data: { audioMaxPlays: 3 }, quiz: { lessonId: "l-quiz" } },
    ]);
    // Two sittings of the same question: one barely used, one used up.
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([
      { userId: "u1", questionId: "q1", plays: 1 },
      { userId: "u1", questionId: "q1", plays: 3 },
    ]);

    const gb = await buildGradebook("c1");
    // The question is counted ONCE even though two rows describe it.
    expect(gb.students[0].cells["l-quiz"].audio).toEqual({
      limited: 1,
      exhausted: 1,
      exceeded: false,
    });
  });

  it("does not credit one learner's plays to another", async () => {
    armAudioCourse();
    prismaMock.enrollment.findMany.mockResolvedValue([
      { user: { id: "u1", name: "Alice", email: "a@x.com", image: null } },
      { user: { id: "u2", name: "Bob", email: "b@x.com", image: null } },
    ]);
    prismaMock.question.findMany.mockResolvedValue([
      { id: "q1", data: { audioMaxPlays: 3 }, quiz: { lessonId: "l-quiz" } },
    ]);
    prismaMock.quizAudioPlay.findMany.mockResolvedValue([
      { userId: "u1", questionId: "q1", plays: 3 },
    ]);

    const gb = await buildGradebook("c1");
    expect(gb.students[0].cells["l-quiz"].audio?.exhausted).toBe(1);
    expect(gb.students[1].cells["l-quiz"].audio?.exhausted).toBe(0);
  });
});

describe("buildGradebook — phạm vi lớp (ClassMembership)", () => {
  it("classId ⇒ học viên lấy từ ClassMembership, KHÔNG từ Enrollment", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2"]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "An", email: "a@x", image: null },
      { id: "u2", name: "Bình", email: "b@x", image: null },
    ]);

    await buildGradebook("c1", { classId: "cls1" });

    expect(prismaMock.enrollment.findMany).not.toHaveBeenCalled();
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["u1", "u2"] } },
        orderBy: { name: "asc" },
      }),
    );
  });

  it("totalStudents = số thành viên lớp, không phải số ghi danh khóa", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2", "u3"]);
    prismaMock.user.findMany.mockResolvedValue([]);
    const gb = await buildGradebook("c1", { classId: "cls1", take: 2 });
    expect(gb.totalStudents).toBe(3);
    expect(prismaMock.enrollment.count).not.toHaveBeenCalled();
  });

  it("S2: membership trùng (nhận→gỡ→nhận lại) chỉ ra MỘT dòng học viên", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "An", email: "a@x", image: null },
    ]);
    const gb = await buildGradebook("c1", { classId: "cls1" });
    expect(gb.students).toHaveLength(1);
  });

  it("phân trang (skip/take) áp trên truy vấn user, không trên membership", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2", "u3"]);
    prismaMock.user.findMany.mockResolvedValue([]);
    await buildGradebook("c1", { classId: "cls1", skip: 1, take: 1 });
    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 1, take: 1 }),
    );
  });

  it("KHÔNG có classId ⇒ giữ nguyên đường cũ (đọc Enrollment) — tương thích ngược", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([]);
    prismaMock.enrollment.count.mockResolvedValue(2);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    await buildGradebook("c1");
    expect(prismaMock.enrollment.findMany).toHaveBeenCalled();
    expect(getClassMemberIds).not.toHaveBeenCalled();
  });

  // F2a: hồ sơ một học sinh đã rời lớp vẫn phải thấy điểm của chính mình.
  function armLeftStudentCourse() {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "l1",
        title: "Essay",
        type: "ASSIGNMENT",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: { id: "a1", maxPoints: 50 },
      },
    ]);
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u9", name: "Cũ", email: "u9@x", image: null },
    ]);
    prismaMock.submission.findMany.mockResolvedValue([
      { userId: "u9", assignmentId: "a1", grade: 7, status: "GRADED" },
    ]);
    prismaMock.assignment.findMany.mockResolvedValue([]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
  }

  it("keepLeft ⇒ giữ đúng userIds đã truyền, không lọc lại theo thành viên hiện tại", async () => {
    armLeftStudentCourse();
    const now = new Date("2026-11-09T00:00:00Z");

    const gb = await buildGradebook("c1", {
      classId: "k1",
      userIds: ["u9"],
      keepLeft: true,
      now,
    });

    expect(prismaMock.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { in: ["u9"] } } }),
    );
    expect(gb.students).toHaveLength(1);
    expect(gb.students[0].user.id).toBe("u9");
    expect(gb.students[0].cells.l1.score).toBe(7);
  });

  it("không có keepLeft ⇒ giữ hành vi cũ: giao với thành viên lớp ⇒ không có dòng nào", async () => {
    armLeftStudentCourse();
    const now = new Date("2026-11-09T00:00:00Z");

    const gb = await buildGradebook("c1", { classId: "k1", userIds: ["u9"], now });

    expect(gb.students).toEqual([]);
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

  it("sanitizes formula-injection triggers in text cells while keeping numeric scores bare", () => {
    const csv = gradebookToCsv({
      items: [
        { lessonId: "l1", assignmentId: null, title: "+cmd", type: "QUIZ", max: 100 },
        { lessonId: "l2", assignmentId: null, title: "@title", type: "QUIZ", max: 100 },
        { lessonId: "l3", assignmentId: null, title: "-neg", type: "QUIZ", max: 100 },
        { lessonId: "l4", assignmentId: null, title: "\ttab", type: "QUIZ", max: 100 },
        { lessonId: "l5", assignmentId: null, title: "\rcr", type: "QUIZ", max: 100 },
      ],
      students: [
        {
          user: {
            id: "u1",
            name: '=HYPERLINK("http://x","y")',
            email: "@evil@x.com",
            image: null,
          },
          cells: {
            l1: { score: 80 },
            l2: { score: 0 },
            l3: { score: -5 },
            l4: { score: null },
            l5: { score: 100 },
          },
        },
        {
          user: { id: "u2", name: "Alice", email: "alice@x.com", image: null },
          cells: {
            l1: { score: 50 },
            l2: { score: null },
            l3: { score: null },
            l4: { score: null },
            l5: { score: null },
          },
        },
      ],
      totalStudents: 2,
    });

    const [header, row1, row2] = csv.split("\n");
    expect(header).toBe(
      "Student,Email,'+cmd (/100),'@title (/100),'-neg (/100),'\ttab (/100),\"'\rcr (/100)\"",
    );
    expect(row1).toBe('"\'=HYPERLINK(""http://x"",""y"")",\'@evil@x.com,80,0,-5,,100');
    expect(row2).toBe("Alice,alice@x.com,50,,,,");
  });

  it("quotes a cell containing a CR in the middle", () => {
    const csv = gradebookToCsv({
      ...gb,
      students: [
        {
          user: { id: "u3", name: "Bob\r=1+1", email: "b@x.com", image: null },
          cells: { lq: { score: 70 }, la: { score: null } },
        },
      ],
    });
    expect(csv.split("\n")[1]).toBe('"Bob\r=1+1",b@x.com,70,');
  });
});

// ── Cờ `missing` (2c-1) ──
describe("buildGradebook — missing (2c-1)", () => {
  const now = new Date("2026-11-09T00:00:00Z");

  /** Một khóa chỉ có bài tập `l1` (assignment `a1`) và một thành viên lớp. */
  function armAssignmentCourse() {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "l1",
        title: "Essay",
        type: "ASSIGNMENT",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: { id: "a1", maxPoints: 50 },
      },
    ]);
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "An", email: "a@x", image: null },
    ]);
  }

  it("quá hạn, không có bài nộp, không override ⇒ missing = true", async () => {
    armAssignmentCourse();
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([
      { id: "a1", dueAt: new Date("2026-11-01T00:00:00Z") },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1", { classId: "k1", now });
    expect(gb.students[0].cells.l1.missing).toBe(true);
  });

  it("hạn nộp đúng bằng `now` ⇒ chưa missing (hạn phải TRƯỚC now)", async () => {
    armAssignmentCourse();
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([{ id: "a1", dueAt: now }]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1", { classId: "k1", now });
    expect(gb.students[0].cells.l1.missing).toBeUndefined();
  });

  it("đã có bài nộp (kể cả chưa chấm) ⇒ không có missing", async () => {
    armAssignmentCourse();
    prismaMock.submission.findMany.mockResolvedValue([
      { userId: "u1", assignmentId: "a1", grade: null, status: "RETURNED" },
    ]);
    prismaMock.assignment.findMany.mockResolvedValue([
      { id: "a1", dueAt: new Date("2026-11-01T00:00:00Z") },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1", { classId: "k1", now });
    expect(gb.students[0].cells.l1.missing).toBeUndefined();
    expect(gb.students[0].cells.l1.score).toBeNull();
    expect(gb.students[0].cells.l1.status).toBe("RETURNED");
  });

  it("averageOnTen ignores a RETURNED cell (score: null) when averaging with a GRADED cell", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "l1",
        title: "A1",
        type: "ASSIGNMENT",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: { id: "a1", maxPoints: 10 },
      },
      {
        id: "l2",
        title: "A2",
        type: "ASSIGNMENT",
        sortOrder: 1,
        module: { sortOrder: 0 },
        section: null,
        assignment: { id: "a2", maxPoints: 10 },
      },
    ]);
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "An", email: "a@x.com", image: null },
    ]);
    prismaMock.submission.findMany.mockResolvedValue([
      { userId: "u1", assignmentId: "a1", grade: 8, status: "GRADED" },
      { userId: "u1", assignmentId: "a2", grade: null, status: "RETURNED" },
    ]);
    prismaMock.assignment.findMany.mockResolvedValue([
      { id: "a1", dueAt: null },
      { id: "a2", dueAt: null },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1", { classId: "k1", now });
    expect(averageOnTen(gb.items, gb.students[0].cells)).toBe(8);
    expect(
      averageOnTen(gb.items, {
        ...gb.students[0].cells,
        l2: { ...gb.students[0].cells.l2, score: 0 },
      }),
    ).toBe(4);
  });

  it("override dời hạn về sau `now` ⇒ không missing", async () => {
    armAssignmentCourse();
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([
      { id: "a1", dueAt: new Date("2026-11-01T00:00:00Z") },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      { lessonId: "l1", dueSet: true, dueAt: new Date("2026-11-20T00:00:00Z") },
    ]);

    const gb = await buildGradebook("c1", { classId: "k1", now });
    expect(gb.students[0].cells.l1.missing).toBeUndefined();
  });

  it("override dueSet + dueAt null (lớp không có hạn) ⇒ không bao giờ missing", async () => {
    armAssignmentCourse();
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([
      { id: "a1", dueAt: new Date("2026-11-01T00:00:00Z") },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      { lessonId: "l1", dueSet: true, dueAt: null },
    ]);

    const gb = await buildGradebook("c1", { classId: "k1", now });
    expect(gb.students[0].cells.l1.missing).toBeUndefined();
  });

  it("không có classId ⇒ không xét missing và không đọc override", async () => {
    prismaMock.lesson.findMany.mockResolvedValue([
      {
        id: "l1",
        title: "Essay",
        type: "ASSIGNMENT",
        sortOrder: 0,
        module: { sortOrder: 0 },
        section: null,
        assignment: { id: "a1", maxPoints: 50 },
      },
    ]);
    prismaMock.enrollment.count.mockResolvedValue(1);
    prismaMock.enrollment.findMany.mockResolvedValue([
      { user: { id: "u1", name: "An", email: "a@x", image: null } },
    ]);
    prismaMock.submission.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1", { now });
    expect(gb.students[0].cells.l1.missing).toBeUndefined();
    expect(prismaMock.classScheduleOverride.findMany).not.toHaveBeenCalled();
  });

  it("ô QUIZ không bao giờ có missing", async () => {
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
        id: "l1",
        title: "Essay",
        type: "ASSIGNMENT",
        sortOrder: 1,
        module: { sortOrder: 0 },
        section: null,
        assignment: { id: "a1", maxPoints: 50 },
      },
    ]);
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", name: "An", email: "a@x", image: null },
    ]);
    prismaMock.quizAttempt.groupBy.mockResolvedValue([]);
    prismaMock.quizAttempt.findMany.mockResolvedValue([]);
    prismaMock.question.findMany.mockResolvedValue([]);
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([
      { id: "a1", dueAt: new Date("2026-11-01T00:00:00Z") },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);

    const gb = await buildGradebook("c1", { classId: "k1", now });
    expect(gb.students[0].cells.l1.missing).toBe(true);
    expect("missing" in gb.students[0].cells.lq).toBe(false);
  });

  it("chỉ đọc override của đúng lớp đang xét", async () => {
    armAssignmentCourse();
    prismaMock.submission.findMany.mockResolvedValue([]);
    prismaMock.assignment.findMany.mockResolvedValue([]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);

    await buildGradebook("c1", { classId: "k1", now });

    expect(prismaMock.classScheduleOverride.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ classId: "k1", lessonId: { in: ["l1"] } }),
      }),
    );
  });
});

describe("getClassPendingGrading", () => {
  it("đếm bài SUBMITTED của thành viên, lọc đúng khóa", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2"]);
    prismaMock.submission.count.mockResolvedValue(3);
    prismaMock.submission.findFirst.mockResolvedValue({ assignment: { lessonId: "l9" } });

    const res = await getClassPendingGrading("c1", "k1");

    expect(res).toEqual({ count: 3, firstLessonId: "l9" });
    const arg = prismaMock.submission.count.mock.calls[0][0];
    expect(arg.where.status).toBe("SUBMITTED");
    expect(arg.where.assignment.lesson.module.courseId).toBe("c1");
    expect(arg.where.userId).toEqual({ in: ["u1", "u2"] });
    expect(prismaMock.submission.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { submittedAt: "asc" },
        where: expect.objectContaining({ userId: { in: ["u1", "u2"] } }),
      }),
    );
  });

  it("không còn bài nào ⇒ firstLessonId null", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1"]);
    prismaMock.submission.count.mockResolvedValue(0);
    prismaMock.submission.findFirst.mockResolvedValue(null);

    expect(await getClassPendingGrading("c1", "k1")).toEqual({
      count: 0,
      firstLessonId: null,
    });
  });

  it("lớp rỗng ⇒ trả sớm, không gọi Prisma", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue([]);

    expect(await getClassPendingGrading("c1", "k1")).toEqual({
      count: 0,
      firstLessonId: null,
    });
    expect(prismaMock.submission.count).not.toHaveBeenCalled();
  });
});
