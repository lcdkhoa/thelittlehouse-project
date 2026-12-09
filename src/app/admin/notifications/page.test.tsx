import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/notifications",
}));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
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

vi.mock("@/i18n/server", () => ({
  getT: async () => (k: string) => k,
}));

vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    notification: {
      findMany: async () => [],
    },
  },
}));

import AdminNotificationsPage from "./page";

describe("AdminNotificationsPage", () => {
  it("renders inside ModernAppPage (single main[data-app-page=list], h1)", async () => {
    const { container } = renderWithProviders(await AdminNotificationsPage());
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "admin.notifications.title",
    );
  });
});
