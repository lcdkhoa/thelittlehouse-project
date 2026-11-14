import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/admin/courses",
}));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (k: string) => k,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: {
      findMany: async () => [],
      count: async () => 7,
    },
    category: {
      findMany: async () => [],
    },
    user: {
      findMany: async () => [],
    },
  },
}));

import AdminCoursesPage from "./page";

describe("AdminCoursesPage", () => {
  it("renders inside AppPage (single main[data-app-page=list], h1)", async () => {
    const { container } = renderWithProviders(
      await AdminCoursesPage({ searchParams: Promise.resolve({}) }),
    );
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("admin.courses.title");
  });
});
