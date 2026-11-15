import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LessonEditorCrumbsPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  isCourseTeacher: vi.fn(),
  findUnique: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: mocks.getCurrentUser,
  isCourseTeacher: mocks.isCourseTeacher,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    lesson: {
      findUnique: mocks.findUnique,
    },
  },
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => (key === "teach.nav.courses" ? "Khoá học" : key),
}));

vi.mock("@/components/AppShell/ShellCrumbs", () => ({
  RailCrumb: () => <div data-testid="rail-crumb" />,
  ShellCrumbs: ({ items }: { items: Array<{ label: string; href?: string }> }) => (
    <nav data-testid="shell-crumbs">
      {items.map((item) => (
        <span key={item.label} data-href={item.href ?? ""}>
          {item.label}
        </span>
      ))}
    </nav>
  ),
}));

describe("LessonEditorCrumbsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUnique.mockResolvedValue({
      title: "Bài 1",
      module: { course: { id: "c1", title: "Khoá Toán" } },
    });
  });

  it("renders RailCrumb when unauthenticated", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    const ui = await LessonEditorCrumbsPage({ params: Promise.resolve({ id: "l1" }) });
    render(ui);
    expect(screen.getByTestId("rail-crumb")).toBeInTheDocument();
  });

  it("renders RailCrumb when user is not admin or course teacher", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "u1", role: "teacher" });
    mocks.isCourseTeacher.mockResolvedValue(false);
    const ui = await LessonEditorCrumbsPage({ params: Promise.resolve({ id: "l1" }) });
    render(ui);
    expect(screen.getByTestId("rail-crumb")).toBeInTheDocument();
    expect(screen.queryByText("Khoá Toán")).not.toBeInTheDocument();
  });

  it("renders course and lesson crumbs for course teacher", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "u1", role: "teacher" });
    mocks.isCourseTeacher.mockResolvedValue(true);
    const ui = await LessonEditorCrumbsPage({ params: Promise.resolve({ id: "l1" }) });
    render(ui);
    expect(screen.getByTestId("shell-crumbs")).toBeInTheDocument();
    expect(screen.getByText("Khoá học")).toHaveAttribute("data-href", "/teach/courses");
    expect(screen.getByText("Khoá Toán")).toHaveAttribute("data-href", "/teach/courses/c1");
    expect(screen.getByText("Bài 1")).toBeInTheDocument();
  });

  it("renders crumbs for admin without checking isCourseTeacher", async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: "a1", role: "admin" });
    const ui = await LessonEditorCrumbsPage({ params: Promise.resolve({ id: "l1" }) });
    render(ui);
    expect(screen.getByTestId("shell-crumbs")).toBeInTheDocument();
    expect(mocks.isCourseTeacher).not.toHaveBeenCalled();
  });
});
