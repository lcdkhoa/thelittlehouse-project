import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../../../../test/render";

vi.mock("../access", () => ({ requireClassroomAccess: vi.fn() }));
vi.mock("@/lib/classroom-filters", () => ({ rosterFilterFromQuery: vi.fn(() => null) }));
vi.mock("@/lib/course-progress", () => ({ getCourseProgress: vi.fn() }));
vi.mock("@/lib/gradebook", () => ({ buildGradebook: vi.fn() }));
vi.mock("@/lib/class-roster", () => ({
  getClassMemberIds: vi.fn(),
  getOpenLearners: vi.fn(),
}));
vi.mock("@/lib/class-seats", () => ({ getSeatStatus: vi.fn() }));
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
vi.mock("./RosterTable", () => ({
  default: function RosterTableStub(props: { rows?: unknown }) {
    return <div data-rows={JSON.stringify(props.rows)} />;
  },
}));

import ClassroomStudentsPage from "./page";
import { requireClassroomAccess } from "../access";
import { getCourseProgress } from "@/lib/course-progress";
import { buildGradebook } from "@/lib/gradebook";
import { getClassMemberIds, getOpenLearners } from "@/lib/class-roster";
import { getSeatStatus } from "@/lib/class-seats";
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
