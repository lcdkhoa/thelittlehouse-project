import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

const mockFindUnique = vi.fn();
const mockRequireClassroomAccess = vi.fn();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    lesson: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
    },
  },
}));

vi.mock("@/app/teach/classroom/[courseId]/access", () => ({
  requireClassroomAccess: (...args: unknown[]) => mockRequireClassroomAccess(...args),
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => (key === "teach.nav.today" ? "Today" : key),
}));

vi.mock("@/components/AppShell/ShellCrumbs", () => ({
  ShellCrumbs: ({ items }: { items: { label: string; href?: string }[] }) => (
    <nav data-testid="shell-crumbs">
      {items.map((item, i) => (
        <span key={i} data-href={item.href ?? ""}>
          {item.label}
        </span>
      ))}
    </nav>
  ),
  RailCrumb: () => <span data-testid="rail-crumb" />,
}));

import GradingCrumbsPage from "./page";

describe("GradingCrumbsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("trả về ShellCrumbs [Hôm nay → /teach, tên bài] khi có quyền", async () => {
    mockFindUnique.mockResolvedValue({
      id: "lesson-1",
      title: "Bài tập 1",
      module: { courseId: "course-1" },
    });
    mockRequireClassroomAccess.mockResolvedValue({ course: { id: "course-1", title: "Course 1" } });

    const el = await GradingCrumbsPage({ params: Promise.resolve({ lessonId: "lesson-1" }) });
    render(el);

    expect(mockRequireClassroomAccess).toHaveBeenCalledWith("course-1");
    const nav = screen.getByTestId("shell-crumbs");
    expect(nav).toHaveTextContent("Today");
    expect(nav).toHaveTextContent("Bài tập 1");
    const first = nav.querySelector('span[data-href="/teach"]');
    expect(first).not.toBeNull();
  });

  it("trả về RailCrumb khi không có quyền (requireClassroomAccess lỗi)", async () => {
    mockFindUnique.mockResolvedValue({
      id: "lesson-1",
      title: "Bài tập bí mật",
      module: { courseId: "course-1" },
    });
    mockRequireClassroomAccess.mockRejectedValue(new Error("Forbidden"));

    const el = await GradingCrumbsPage({ params: Promise.resolve({ lessonId: "lesson-1" }) });
    render(el);

    expect(screen.getByTestId("rail-crumb")).toBeInTheDocument();
    expect(screen.queryByText("Bài tập bí mật")).not.toBeInTheDocument();
  });

  it("trả về RailCrumb khi không tìm thấy bài học", async () => {
    mockFindUnique.mockResolvedValue(null);

    const el = await GradingCrumbsPage({ params: Promise.resolve({ lessonId: "missing" }) });
    render(el);

    expect(mockRequireClassroomAccess).not.toHaveBeenCalled();
    expect(screen.getByTestId("rail-crumb")).toBeInTheDocument();
  });
});
