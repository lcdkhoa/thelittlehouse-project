import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../../../test/render";

vi.mock("../access", () => ({ requireClassroomAccess: vi.fn() }));
vi.mock("@/lib/classroom-filters", () => ({ rosterFilterFromQuery: vi.fn(() => null) }));
vi.mock("@/lib/course-progress", () => ({ getCourseProgress: vi.fn() }));
vi.mock("@/lib/gradebook", () => ({ buildGradebook: vi.fn() }));
vi.mock("@/lib/class-roster", () => ({
  getClassMemberIds: vi.fn(),
  getOpenLearners: vi.fn(),
}));
vi.mock("@/lib/class-seats", () => ({ getSeatStatus: vi.fn() }));
vi.mock("@/lib/student-code-service", () => ({ getCodeMap: vi.fn() }));
vi.mock("@/i18n/server", () => ({ getT: vi.fn(async () => (key: string) => key) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findMany: vi.fn() },
    enrollment: { findMany: vi.fn() },
    lesson: { findMany: vi.fn() },
  },
}));
vi.mock("./AddStudentsDialog", () => ({
  default: function AddStudentsDialogStub() {
    return <div>add</div>;
  },
}));
vi.mock("./StudentCodesDialog", () => ({
  default: function StudentCodesDialogStub(props: { classId: string; classTitle: string }) {
    return (
      <div
        data-student-codes-dialog
        data-class-id={props.classId}
        data-class-title={props.classTitle}
      />
    );
  },
}));
vi.mock("./RosterTable", () => ({
  default: function RosterTableStub(props: {
    rows?: unknown;
    canEditCodes?: boolean;
    codesNotice?: unknown;
  }) {
    return (
      <div
        data-rows={JSON.stringify(props.rows)}
        data-can-edit={String(props.canEditCodes)}
        data-has-notice={String(Boolean(props.codesNotice))}
      />
    );
  },
}));

import ClassroomStudentsPage from "./page";
import { requireClassroomAccess } from "../access";
import { getCourseProgress } from "@/lib/course-progress";
import { buildGradebook } from "@/lib/gradebook";
import { getClassMemberIds, getOpenLearners } from "@/lib/class-roster";
import { getSeatStatus } from "@/lib/class-seats";
import { getCodeMap } from "@/lib/student-code-service";
import { prisma } from "@/lib/prisma";

async function renderPage() {
  const ui = await ClassroomStudentsPage({
    params: Promise.resolve({ courseId: "c1" }),
    searchParams: Promise.resolve({}),
  });
  return renderWithProviders(ui);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCodeMap).mockResolvedValue(new Map([["u1", "12B2-07"]]));
  vi.mocked(requireClassroomAccess).mockResolvedValue({
    user: { id: "t1", role: "teacher" },
    course: { id: "c1", title: "Course", ownerId: "owner" },
    classes: [],
    activeClass: {
      id: "k1",
      kind: "MANAGED",
      status: "ACTIVE",
      seatCount: 0,
      title: "Class 1",
    },
  } as never);
  vi.mocked(getClassMemberIds).mockResolvedValue(["u1"] as never);
  vi.mocked(getOpenLearners).mockResolvedValue([] as never);
  vi.mocked(getSeatStatus).mockResolvedValue({
    accountUsed: 0,
    accountLimit: 10,
    perClassLimit: 10,
    bonusSeats: 0,
    bonusExpiresAt: null,
    periodLearners: 0,
    periodFrom: new Date(0),
    periodTo: new Date(0),
  } as never);
  vi.mocked(prisma.user.findMany).mockResolvedValue([
    { id: "u1", name: "Alice", email: "a@b.com", image: null },
  ] as never);
  vi.mocked(prisma.enrollment.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.lesson.findMany).mockResolvedValue([
    { id: "l1", title: "Lesson 1" },
    { id: "l2", title: "Lesson 2" },
  ] as never);
  vi.mocked(getCourseProgress).mockResolvedValue({
    totalLessons: 2,
    byUser: new Map([["u1", { completed: 0, lastLessonId: null }]]),
  } as never);
  vi.mocked(buildGradebook).mockResolvedValue({
    items: [],
    students: [],
    totalStudents: 0,
  } as never);
});

describe("ClassroomStudentsPage — gradebook missing", () => {
  it("uses per-cell missing flags and passes classId/now to the gradebook", async () => {
    vi.mocked(buildGradebook).mockResolvedValue({
      items: [
        { lessonId: "l1", max: 10 },
        { lessonId: "l2", max: 10 },
      ],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: {
            l1: { score: null, missing: true },
            l2: { score: null },
          },
        },
      ],
      totalStudents: 1,
    } as never);

    const { container } = await renderPage();
    const el = container.querySelector("[data-rows]");
    const rows = JSON.parse(el?.getAttribute("data-rows") ?? "[]");
    expect(rows[0].missing).toBe(1);

    const opts = vi.mocked(buildGradebook).mock.calls[0][1];
    expect(opts).toMatchObject({ classId: "k1" });
    expect(opts?.now).toBeInstanceOf(Date);
  });
});

describe("ClassroomStudentsPage — student codes", () => {
  const access = (over: Record<string, unknown> = {}) => ({
    user: { id: "t1", role: "teacher" },
    course: { id: "c1", title: "Course", ownerId: "owner" },
    classes: [],
    activeClass: { id: "k1", kind: "MANAGED", status: "ACTIVE", seatCount: 0, title: "Class 1" },
    ...over,
  });

  const readProps = (container: HTMLElement) => ({
    rows: JSON.parse(container.querySelector("[data-rows]")?.getAttribute("data-rows") ?? "[]"),
    canEditCodes: container.querySelector("[data-can-edit]")?.getAttribute("data-can-edit"),
    hasNotice: container.querySelector("[data-has-notice]")?.getAttribute("data-has-notice"),
  });

  it("puts the class code map on the roster rows", async () => {
    const { container } = await renderPage();
    const { rows } = readProps(container);
    expect(rows[0].code).toBe("12B2-07");
    expect(getCodeMap).toHaveBeenCalledWith("k1", ["u1"]);
  });

  it("lets the course owner edit codes", async () => {
    vi.mocked(requireClassroomAccess).mockResolvedValue(
      access({ course: { id: "c1", title: "Course", ownerId: "t1" } }) as never,
    );
    const { container } = await renderPage();
    expect(readProps(container).canEditCodes).toBe("true");
  });

  it("hides the editor from a co-teacher", async () => {
    const { container } = await renderPage();
    expect(readProps(container).canEditCodes).toBe("false");
  });

  it("lets an admin edit codes", async () => {
    vi.mocked(requireClassroomAccess).mockResolvedValue(
      access({ user: { id: "a1", role: "admin" } }) as never,
    );
    const { container } = await renderPage();
    expect(readProps(container).canEditCodes).toBe("true");
  });

  it("keeps the editor for the owner of an ENDED class", async () => {
    vi.mocked(requireClassroomAccess).mockResolvedValue(
      access({
        course: { id: "c1", title: "Course", ownerId: "t1" },
        activeClass: { id: "k1", kind: "MANAGED", status: "ENDED", seatCount: 0, title: "Class 1" },
      }) as never,
    );
    const { container } = await renderPage();
    expect(readProps(container).canEditCodes).toBe("true");
  });

  it("an OPEN class has no codes and never reads the code map", async () => {
    vi.mocked(requireClassroomAccess).mockResolvedValue(
      access({
        activeClass: { id: "k2", kind: "OPEN", status: "ACTIVE", seatCount: 0, title: null },
      }) as never,
    );
    vi.mocked(getOpenLearners).mockResolvedValue([
      { id: "u1", name: "Alice", email: "a@b.com", image: null },
    ] as never);

    const { container } = await renderPage();
    const { rows, canEditCodes } = readProps(container);

    expect(rows[0].code).toBeNull();
    expect(canEditCodes).toBe("false");
    expect(getCodeMap).not.toHaveBeenCalled();
  });

  it("warns the owner when some learners have no code", async () => {
    vi.mocked(requireClassroomAccess).mockResolvedValue(
      access({ course: { id: "c1", title: "Course", ownerId: "t1" } }) as never,
    );
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2"] as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Alice", email: "a@b.com", image: null },
      { id: "u2", name: "Bob", email: "b@b.com", image: null },
    ] as never);

    const { container } = await renderPage();
    expect(readProps(container).hasNotice).toBe("true");
  });

  it("does not show the missing-codes notice to a co-teacher", async () => {
    vi.mocked(getCodeMap).mockResolvedValue(new Map() as never);

    const { container } = await renderPage();
    expect(readProps(container).canEditCodes).toBe("false");
    expect(readProps(container).hasNotice).toBe("false");
  });

  it("still sorts the roster by progress percent ascending", async () => {
    vi.mocked(getClassMemberIds).mockResolvedValue(["u1", "u2"] as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "u1", name: "Zed", email: "z@x.com", image: null },
      { id: "u2", name: "Amy", email: "a@x.com", image: null },
    ] as never);
    vi.mocked(getCourseProgress).mockResolvedValue({
      totalLessons: 2,
      byUser: new Map([
        ["u1", { completed: 2 }],
        ["u2", { completed: 0 }],
      ]),
    } as never);

    const { container } = await renderPage();
    expect(readProps(container).rows.map((r: { userId: string }) => r.userId)).toEqual([
      "u2",
      "u1",
    ]);
  });

  it("shows the student-codes link and dialog to the owner of an ACTIVE class", async () => {
    vi.mocked(requireClassroomAccess).mockResolvedValue(
      access({ course: { id: "c1", title: "Course", ownerId: "t1" } }) as never,
    );
    const { container } = await renderPage();
    expect(screen.getByRole("link", { name: "teach.class.codes.openDialog" })).toHaveAttribute(
      "href",
      "?class=k1&codes=auto",
    );
    expect(container.querySelector("[data-student-codes-dialog]")).toBeInTheDocument();
    expect(screen.getByText("add")).toBeInTheDocument();
  });

  it("hides the student-codes link and dialog from a co-teacher", async () => {
    const { container } = await renderPage();
    expect(
      screen.queryByRole("link", { name: "teach.class.codes.openDialog" }),
    ).not.toBeInTheDocument();
    expect(container.querySelector("[data-student-codes-dialog]")).not.toBeInTheDocument();
    expect(screen.getByText("add")).toBeInTheDocument();
  });

  it("shows the student-codes link but not AddStudentsDialog for an ENDED class", async () => {
    vi.mocked(requireClassroomAccess).mockResolvedValue(
      access({
        course: { id: "c1", title: "Course", ownerId: "t1" },
        activeClass: { id: "k1", kind: "MANAGED", status: "ENDED", seatCount: 0, title: "Class 1" },
      }) as never,
    );
    const { container } = await renderPage();
    expect(screen.getByRole("link", { name: "teach.class.codes.openDialog" })).toHaveAttribute(
      "href",
      "?class=k1&codes=auto",
    );
    expect(container.querySelector("[data-student-codes-dialog]")).toBeInTheDocument();
    expect(screen.queryByText("add")).not.toBeInTheDocument();
  });
});
