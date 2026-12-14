import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/users",
}));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (k: string) => k,
}));

vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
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

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findMany: async () => [],
      count: async () => 42,
    },
  },
}));

import AdminUsersPage from "./page";

describe("AdminUsersPage", () => {
  it("renders inside ModernAppPage (single main[data-app-page=list], h1, count)", async () => {
    const { container } = renderWithProviders(
      await AdminUsersPage({ searchParams: Promise.resolve({}) }),
    );
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("admin.users.title");
    expect(heading).toHaveTextContent("42");
    const toolbar = container.querySelector('[data-testid="app-page-toolbar"]');
    expect(toolbar).not.toBeNull();
    expect(toolbar?.querySelector("input")).not.toBeNull();
  });
});
