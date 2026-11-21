import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShellNavProvider } from "@/components/AppShell/shell-nav-context";
import { renderWithProviders, screen } from "../../../../../../test/render";
import AdminCourseCrumbsPage from "./page";

const mockGetCurrentUser = vi.fn();
vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => mockGetCurrentUser(),
}));
vi.mock("@/lib/admin-page-guard", () => ({
  requireAdminPage: vi.fn(async () => ({
    id: "admin-1",
    email: "a@x.dev",
    role: "admin",
    tier: "free",
    tierExpiresAt: null,
    themePreset: null,
    patternIntensity: null,
    roleChosenAt: null,
  })),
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
  getT: async () => (key: string) => (key === "admin.nav.courses" ? "Courses" : key),
}));

describe("AdminCourseCrumbsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders course title trail for admin", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "a1", role: "admin" });
    mockFindUnique.mockResolvedValue({ title: "Toán 10" });

    const ui = await AdminCourseCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    renderWithProviders(
      <ShellNavProvider activeLabelKey="admin.nav.courses">{ui}</ShellNavProvider>,
    );

    const link = screen.getByRole("link", { name: "Courses" });
    expect(link).toHaveAttribute("href", "/admin/courses");
    expect(screen.getByText("Toán 10")).toBeInTheDocument();
  });

  it("renders RailCrumb and does NOT query prisma for non-admin (teacher)", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "t1", role: "teacher" });

    const ui = await AdminCourseCrumbsPage({ params: Promise.resolve({ id: "c1" }) });
    renderWithProviders(
      <ShellNavProvider activeLabelKey="admin.nav.courses">{ui}</ShellNavProvider>,
    );

    expect(screen.getByText("Courses")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Courses" })).toBeNull();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("renders RailCrumb when course is not found", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "a1", role: "admin" });
    mockFindUnique.mockResolvedValue(null);

    const ui = await AdminCourseCrumbsPage({ params: Promise.resolve({ id: "missing" }) });
    renderWithProviders(
      <ShellNavProvider activeLabelKey="admin.nav.courses">{ui}</ShellNavProvider>,
    );

    expect(screen.getByText("Courses")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Courses" })).toBeNull();
  });
});
