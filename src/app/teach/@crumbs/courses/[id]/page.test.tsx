import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const mockGetCurrentUser = vi.fn();
const mockIsCourseTeacher = vi.fn();
const mockCourseTeacherFindUnique = vi.fn();
const mockCourseFindUnique = vi.fn();

vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => mockGetCurrentUser(),
  isCourseTeacher: (...args: unknown[]) => mockIsCourseTeacher(...args),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    courseTeacher: {
      findUnique: (...args: unknown[]) => mockCourseTeacherFindUnique(...args),
    },
    course: {
      findUnique: (...args: unknown[]) => mockCourseFindUnique(...args),
    },
  },
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => (key === "teach.nav.courses" ? "Courses" : key),
}));

vi.mock("@/components/AppShell/ShellCrumbs", () => ({
  ShellCrumbs: ({ items }: { items: { label: string; href?: string }[] }) => (
    <nav data-testid="shell-crumbs">
      {items.map((item, i) => (
        <span key={i} data-href={item.href}>
          {item.label}
        </span>
      ))}
    </nav>
  ),
  RailCrumb: () => <div data-testid="rail-crumb" />,
}));

import CourseEditorCrumbsPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("@crumbs/courses/[id]/page", () => {
  it("renders RailCrumb and does not call prisma.course.findUnique for unauthenticated user", async () => {
    mockGetCurrentUser.mockResolvedValue(null);

    const el = await CourseEditorCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    render(el);

    expect(screen.getByTestId("rail-crumb")).toBeInTheDocument();
    expect(mockCourseFindUnique).not.toHaveBeenCalled();
  });

  it("renders RailCrumb and does not call prisma.course.findUnique for stranger", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u-stranger", role: "teacher" });
    mockIsCourseTeacher.mockResolvedValue(false);
    mockCourseTeacherFindUnique.mockResolvedValue(null);

    const el = await CourseEditorCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    render(el);

    expect(screen.getByTestId("rail-crumb")).toBeInTheDocument();
    expect(mockCourseFindUnique).not.toHaveBeenCalled();
  });

  it("renders ShellCrumbs with course title for course teacher", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u-teacher", role: "teacher" });
    mockIsCourseTeacher.mockResolvedValue(true);
    mockCourseFindUnique.mockResolvedValue({ title: "Algebra 101" });

    const el = await CourseEditorCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    render(el);

    expect(screen.getByTestId("shell-crumbs")).toBeInTheDocument();
    expect(screen.getByText("Courses")).toHaveAttribute("data-href", "/teach/courses");
    expect(screen.getByText("Algebra 101")).toBeInTheDocument();
  });

  it("renders ShellCrumbs with course title for PENDING invited teacher", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u-pending", role: "teacher" });
    mockIsCourseTeacher.mockResolvedValue(false);
    mockCourseTeacherFindUnique.mockResolvedValue({ status: "PENDING" });
    mockCourseFindUnique.mockResolvedValue({ title: "Algebra 101" });

    const el = await CourseEditorCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    render(el);

    expect(screen.getByTestId("shell-crumbs")).toBeInTheDocument();
    expect(screen.getByText("Algebra 101")).toBeInTheDocument();
  });

  it("renders ShellCrumbs with course title for admin", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u-admin", role: "admin" });
    mockCourseFindUnique.mockResolvedValue({ title: "Algebra 101" });

    const el = await CourseEditorCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    render(el);

    expect(screen.getByTestId("shell-crumbs")).toBeInTheDocument();
    expect(screen.getByText("Algebra 101")).toBeInTheDocument();
    expect(mockIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("omits course title for DECLINED invited teacher", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u-declined", role: "teacher" });
    mockIsCourseTeacher.mockResolvedValue(false);
    mockCourseTeacherFindUnique.mockResolvedValue({ status: "DECLINED" });
    mockCourseFindUnique.mockResolvedValue({ title: "Algebra 101" });

    const el = await CourseEditorCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    render(el);

    expect(screen.queryByText("Algebra 101")).not.toBeInTheDocument();
  });

  it("renders RailCrumb when course does not exist", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "u-admin", role: "admin" });
    mockCourseFindUnique.mockResolvedValue(null);

    const el = await CourseEditorCrumbsPage({ params: Promise.resolve({ id: "missing" }) });
    render(el);

    expect(screen.getByTestId("rail-crumb")).toBeInTheDocument();
    expect(screen.queryByText("Algebra 101")).not.toBeInTheDocument();
  });
});
