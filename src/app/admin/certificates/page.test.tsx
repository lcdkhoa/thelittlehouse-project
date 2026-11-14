import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/certificates",
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (k: string) => k,
}));

vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    certRevocationRequest: {
      findMany: async () => [],
    },
    user: {
      findMany: async () => [],
    },
  },
}));

import AdminCertificatesPage from "./page";

describe("AdminCertificatesPage", () => {
  it("renders inside AppPage (single main[data-app-page=list], h1)", async () => {
    const { container } = renderWithProviders(await AdminCertificatesPage());
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("admin.certificates.title");
  });
});
