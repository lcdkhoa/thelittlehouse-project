import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassroomCrumbsPage from "./page";

const mockNotFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({
  notFound: () => mockNotFound(),
}));

const mockRequireClassroomAccess = vi.fn();
vi.mock("@/app/teach/classroom/[courseId]/access", () => ({
  requireClassroomAccess: (courseId: string) => mockRequireClassroomAccess(courseId),
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => (key === "teach.hub.navLabel" ? "Lớp học" : key),
}));

vi.mock("@/components/AppShell/ShellCrumbs", () => ({
  ShellCrumbs: ({ items }: { items: Array<{ label: string; href?: string }> }) => (
    <nav aria-label="breadcrumb">
      {items.map((item, idx) =>
        item.href ? (
          <a key={idx} href={item.href}>
            {item.label}
          </a>
        ) : (
          <span key={idx}>{item.label}</span>
        ),
      )}
    </nav>
  ),
}));

describe("ClassroomCrumbsPage", () => {
  beforeEach(() => {
    mockNotFound.mockClear();
    mockRequireClassroomAccess.mockReset();
  });

  it("renders Lớp học link and course title for course teacher", async () => {
    mockRequireClassroomAccess.mockResolvedValue({
      user: { id: "t1", role: "teacher" },
      course: { id: "c1", title: "Toán 101" },
    });

    const ui = await ClassroomCrumbsPage({ params: Promise.resolve({ courseId: "c1" }) });
    render(ui as ReactNode);

    const link = screen.getByRole("link", { name: "Lớp học" });
    expect(link).toHaveAttribute("href", "/teach/classroom");
    expect(screen.getByText("Toán 101")).toBeInTheDocument();
  });

  it("calls notFound and does not render course title when unauthorized", async () => {
    mockRequireClassroomAccess.mockImplementation(() => mockNotFound());

    await expect(
      ClassroomCrumbsPage({ params: Promise.resolve({ courseId: "c1" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mockNotFound).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Toán 101")).not.toBeInTheDocument();
  });

  it("renders course title for admin", async () => {
    mockRequireClassroomAccess.mockResolvedValue({
      user: { id: "a1", role: "admin" },
      course: { id: "c1", title: "Vật lý 202" },
    });

    const ui = await ClassroomCrumbsPage({ params: Promise.resolve({ courseId: "c1" }) });
    render(ui as ReactNode);

    expect(screen.getByText("Vật lý 202")).toBeInTheDocument();
  });
});
