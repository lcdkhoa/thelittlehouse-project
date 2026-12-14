import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";

const { ADMIN, requireAdminPageMock, certFindMany, userFindMany } = vi.hoisted(() => {
  const ADMIN = {
    id: "admin-1",
    email: "a@x.dev",
    role: "admin",
    tier: "free",
    tierExpiresAt: null,
    themePreset: null,
    patternIntensity: null,
    roleChosenAt: null,
  };
  return {
    ADMIN,
    requireAdminPageMock: vi.fn(async () => ADMIN),
    certFindMany: vi.fn(async () => []),
    userFindMany: vi.fn(async () => []),
  };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/certificates",
}));

vi.mock("@/lib/admin-page-guard", () => ({
  requireAdminPage: requireAdminPageMock,
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (k: string) => k,
}));

vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    certRevocationRequest: { findMany: certFindMany },
    user: { findMany: userFindMany },
  },
}));

import AdminCertificatesPage from "./page";

describe("AdminCertificatesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdminPageMock.mockResolvedValue(ADMIN);
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1)", async () => {
    const { container } = renderWithProviders(await AdminCertificatesPage());
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("admin.certificates.title");
  });

  it("rejects with NEXT_NOT_FOUND and skips prisma when requireAdminPage rejects", async () => {
    requireAdminPageMock.mockRejectedValueOnce(new Error("NEXT_NOT_FOUND"));

    await expect(AdminCertificatesPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(certFindMany).not.toHaveBeenCalled();
    expect(userFindMany).not.toHaveBeenCalled();
  });
});
