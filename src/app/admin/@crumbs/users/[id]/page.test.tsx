import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShellNavProvider } from "@/components/AppShell/shell-nav-context";
import { renderWithProviders, screen } from "../../../../../../test/render";
import AdminUserCrumbsPage from "./page";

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
    user: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
    },
  },
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => (key === "admin.nav.users" ? "Users" : key),
}));

describe("AdminUserCrumbsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders user name trail for admin", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "a1", role: "admin" });
    mockFindUnique.mockResolvedValue({ name: "Nguyễn Văn A" });

    const ui = await AdminUserCrumbsPage({ params: Promise.resolve({ id: "u1" }) });
    renderWithProviders(<ShellNavProvider activeLabelKey="admin.nav.users">{ui}</ShellNavProvider>);

    const link = screen.getByRole("link", { name: "Users" });
    expect(link).toHaveAttribute("href", "/admin/users");
    expect(screen.getByText("Nguyễn Văn A")).toBeInTheDocument();
  });

  it("renders RailCrumb and does NOT query prisma for non-admin (teacher)", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "t1", role: "teacher" });

    const ui = await AdminUserCrumbsPage({ params: Promise.resolve({ id: "u1" }) });
    renderWithProviders(<ShellNavProvider activeLabelKey="admin.nav.users">{ui}</ShellNavProvider>);

    expect(screen.getByText("Users")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("renders RailCrumb when user is not found", async () => {
    mockGetCurrentUser.mockResolvedValue({ id: "a1", role: "admin" });
    mockFindUnique.mockResolvedValue(null);

    const ui = await AdminUserCrumbsPage({ params: Promise.resolve({ id: "missing" }) });
    renderWithProviders(<ShellNavProvider activeLabelKey="admin.nav.users">{ui}</ShellNavProvider>);

    expect(screen.getByText("Users")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
  });
});
