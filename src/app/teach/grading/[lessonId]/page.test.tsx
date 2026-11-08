import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { notFound } from "next/navigation";
import { renderWithProviders } from "../../../../../test/render";

const NOT_FOUND = new Error("NEXT_NOT_FOUND");

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/teach/grading/les-1",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    lesson: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/teacher-hub", () => ({
  getOverdueStudentsForLesson: vi.fn(),
}));

vi.mock("@/app/teach/classroom/[courseId]/access", () => ({
  requireClassroomAccess: vi.fn(),
}));

vi.mock("@/app/teach/components/grading/GradingDesk", () => ({
  default: function GradingDeskStub(props: {
    lessonTitle: string;
    courseTitle: string;
    overdueStudents: { userId: string }[];
    initialSubmissionId?: string | null;
    initialStudentId?: string | null;
  }) {
    return (
      <div data-testid="grading-desk">
        <span>lesson:{props.lessonTitle}</span>
        <span>course:{props.courseTitle}</span>
        <span>overdue-count:{props.overdueStudents.length}</span>
        <span>sub:{props.initialSubmissionId ?? "none"}</span>
        <span>student:{props.initialStudentId ?? "none"}</span>
      </div>
    );
  },
}));

import GradingPage from "./page";
import { prisma } from "@/lib/prisma";
import { getOverdueStudentsForLesson } from "@/lib/teacher-hub";
import { requireClassroomAccess } from "@/app/teach/classroom/[courseId]/access";

const prismaMock = vi.mocked(prisma);
const mockedAccess = vi.mocked(requireClassroomAccess);
const mockedGetOverdue = vi.mocked(getOverdueStudentsForLesson);

describe("GradingPage (/teach/grading/[lessonId])", () => {
  const teacherOwner = { id: "t-owner", role: "teacher" };
  const coTeacherAccepted = { id: "t-coteacher", role: "teacher" };
  const adminUser = { id: "admin-1", role: "admin" };
  const course = { id: "c1", title: "Khóa Học Chuẩn", slug: "khoa-hoc-chuan", ownerId: "t-owner" };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function setupLesson(assignment: Record<string, unknown> | null = {}) {
    prismaMock.lesson.findUnique.mockResolvedValue({
      id: "les-1",
      title: "Bài tập 1",
      module: { courseId: "c1" },
      assignment: assignment
        ? {
            id: "a1",
            maxPoints: 100,
            dueAt: new Date("2026-11-01T00:00:00Z"),
            rubric: null,
            questions: null,
            ...assignment,
          }
        : null,
    } as never);
  }

  it("cho phép chủ khoá vào màn chấm bài", async () => {
    setupLesson();
    mockedAccess.mockResolvedValue({
      user: teacherOwner,
      course,
      classes: [],
      activeClass: null,
    } as never);
    mockedGetOverdue.mockResolvedValue([
      { userId: "u-overdue", name: "Em Quá Hạn", dueAt: new Date() },
    ]);

    const ui = await GradingPage({
      params: Promise.resolve({ lessonId: "les-1" }),
      searchParams: Promise.resolve({ submission: "s1", student: "u1" }),
    });

    renderWithProviders(ui);
    expect(screen.getByTestId("grading-desk")).toBeInTheDocument();
    expect(screen.getByText("lesson:Bài tập 1")).toBeInTheDocument();
    expect(screen.getByText("course:Khóa Học Chuẩn")).toBeInTheDocument();
    expect(screen.getByText("overdue-count:1")).toBeInTheDocument();
    expect(screen.getByText("sub:s1")).toBeInTheDocument();
    expect(screen.getByText("student:u1")).toBeInTheDocument();
    expect(mockedAccess).toHaveBeenCalledWith("c1");
  });

  it("cho phép co-teacher ACCEPTED vào màn chấm bài", async () => {
    setupLesson();
    mockedAccess.mockResolvedValue({
      user: coTeacherAccepted,
      course,
      classes: [],
      activeClass: null,
    } as never);
    mockedGetOverdue.mockResolvedValue([]);

    const ui = await GradingPage({
      params: Promise.resolve({ lessonId: "les-1" }),
      searchParams: Promise.resolve({}),
    });

    renderWithProviders(ui);
    expect(screen.getByTestId("grading-desk")).toBeInTheDocument();
  });

  it("cho phép admin vào màn chấm bài", async () => {
    setupLesson();
    mockedAccess.mockResolvedValue({
      user: adminUser,
      course,
      classes: [],
      activeClass: null,
    } as never);
    mockedGetOverdue.mockResolvedValue([]);

    const ui = await GradingPage({
      params: Promise.resolve({ lessonId: "les-1" }),
      searchParams: Promise.resolve({}),
    });

    renderWithProviders(ui);
    expect(screen.getByTestId("grading-desk")).toBeInTheDocument();
  });

  it("chặn co-teacher PENDING (requireClassroomAccess ném notFound)", async () => {
    setupLesson();
    mockedAccess.mockRejectedValue(NOT_FOUND);

    await expect(
      GradingPage({
        params: Promise.resolve({ lessonId: "les-1" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(NOT_FOUND);
  });

  it("chặn student (requireClassroomAccess ném notFound)", async () => {
    setupLesson();
    mockedAccess.mockRejectedValue(NOT_FOUND);

    await expect(
      GradingPage({
        params: Promise.resolve({ lessonId: "les-1" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(NOT_FOUND);
  });

  it("trả về notFound khi bài học không tồn tại", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(null);

    await expect(
      GradingPage({
        params: Promise.resolve({ lessonId: "missing" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(NOT_FOUND);
    expect(notFound).toHaveBeenCalled();
  });

  it("trả về notFound khi bài học không phải là Bài tập (assignment = null)", async () => {
    setupLesson(null);

    await expect(
      GradingPage({
        params: Promise.resolve({ lessonId: "reading-lesson" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(NOT_FOUND);
    expect(notFound).toHaveBeenCalled();
  });
});
