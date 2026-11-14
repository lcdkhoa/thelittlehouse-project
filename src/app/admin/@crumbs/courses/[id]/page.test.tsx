import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AdminCourseCrumbsPage from "./page";

const mockGetCurrentUser = vi.fn();
vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));

const mockFindUnique = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
    },
  },
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => (key === "admin.nav.courses" ? "Khoá học" : key),
}));

vi.mock("@/components/AppShell/ShellCrumbs", () => ({
  RailCrumb: () => <span data-testid="rail-crumb">rail</span>,
  TrailCrumbs: ({ trail }: { trail: { label: string; href?: string }[] }) => (
    <nav data-testid="trail-crumbs" data-trail={JSON.stringify(trail)} />
  ),
}));

describe("AdminCourseCrumbsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders course title trail for admin", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "a1", role: "admin" });
    mockFindUnique.mockResolvedValue({ title: "Toán 10" });

    const ui = await AdminCourseCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    render(ui);

    const trail = JSON.parse(screen.getByTestId("trail-crumbs").getAttribute("data-trail") ?? "[]");
    expect(trail).toEqual([{ label: "Khoá học", href: "/admin/courses" }, { label: "Toán 10" }]);
  });

  it("renders RailCrumb and does NOT query prisma for non-admin (teacher)", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "t1", role: "teacher" });

    const ui = await AdminCourseCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    render(ui);

    expect(screen.getByTestId("rail-crumb")).toBeInTheDocument();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("renders RailCrumb when course is not found", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "a1", role: "admin" });
    mockFindUnique.mockResolvedValue(null);

    const ui = await AdminCourseCrumbsPage({ params: Promise.resolve({ id: "missing" }) });
    render(ui);

    expect(screen.getByTestId("rail-crumb")).toBeInTheDocument();
  });
});
