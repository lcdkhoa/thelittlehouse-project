import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ReactNode } from "react";
import { renderWithProviders, screen } from "../../../../../test/render";
import AdminCourseProgressPage, { generateMetadata } from "./page";

const { notFoundMock, courseFindUnique, lessonProgressFindMany } = vi.hoisted(() => ({
  notFoundMock: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  courseFindUnique: vi.fn(),
  lessonProgressFindMany: vi.fn(),
}));
const { requireAdminPageMock, isAdminPageViewerMock, ADMIN } = vi.hoisted(() => {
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
  return { requireAdminPageMock: vi.fn(), isAdminPageViewerMock: vi.fn(), ADMIN };
});

vi.mock("@/lib/admin-page-guard", () => ({
  requireAdminPage: requireAdminPageMock,
  isAdminPageViewer: isAdminPageViewerMock,
}));

vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin/courses/c1",
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) => (
    <a href={typeof href === "string" ? href : "#"}>{children}</a>
  ),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    course: { findUnique: courseFindUnique },
    lessonProgress: { findMany: lessonProgressFindMany },
    user: { findMany: vi.fn() },
  },
}));

vi.mock("@/i18n/server", () => ({
  getT: async () => (key: string) => key,
}));

vi.mock("./CourseProgressPanel", () => ({
  default: ({ courseId }: { courseId: string }) => (
    <div data-testid="course-progress-panel">{courseId}</div>
  ),
}));

const baseCourse = {
  id: "c1",
  title: "Khoá React",
  slug: "khoa-react",
  coverImage: null,
  visibility: "DRAFT",
  owner: { name: "Nguyễn A", email: "a@example.com" },
  modules: [],
  enrollments: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  requireAdminPageMock.mockResolvedValue(ADMIN);
  isAdminPageViewerMock.mockResolvedValue(true);
  lessonProgressFindMany.mockResolvedValue([]);
});

describe("AdminCourseProgressPage", () => {
  it("generateMetadata returns {} for a non-admin before querying prisma", async () => {
    isAdminPageViewerMock.mockResolvedValue(false);

    await expect(generateMetadata({ params: Promise.resolve({ id: "c1" }) })).resolves.toEqual({});
    expect(courseFindUnique).not.toHaveBeenCalled();
  });

  it("identity strip shows owner and visibility", async () => {
    courseFindUnique.mockResolvedValue(baseCourse);
    renderWithProviders(await AdminCourseProgressPage({ params: Promise.resolve({ id: "c1" }) }));

    expect(screen.getByText("admin.courseDetail.owner: Nguyễn A")).toBeInTheDocument();
    expect(screen.getByText("admin.courseDetail.visibility.DRAFT")).toBeInTheDocument();
    expect(screen.getByTestId("course-progress-panel")).toHaveTextContent("c1");
    const viewLink = screen.getByRole("link", { name: /admin\.courseDetail\.viewCourse/ });
    expect(viewLink).toHaveAttribute("href", "/courses/khoa-react");
  });

  it("missing owner shows a dash", async () => {
    courseFindUnique.mockResolvedValue({ ...baseCourse, owner: null });
    renderWithProviders(await AdminCourseProgressPage({ params: Promise.resolve({ id: "c1" }) }));

    expect(screen.getByText("admin.courseDetail.owner: —")).toBeInTheDocument();
  });

  it("unknown course calls notFound", async () => {
    courseFindUnique.mockResolvedValue(null);

    await expect(
      AdminCourseProgressPage({ params: Promise.resolve({ id: "missing" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalled();
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1, no breadcrumb)", async () => {
    courseFindUnique.mockResolvedValue(baseCourse);
    const { container } = renderWithProviders(
      await AdminCourseProgressPage({ params: Promise.resolve({ id: "c1" }) }),
    );
    expect(container.querySelectorAll('main[data-app-page="list"]')).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Khoá React");
    expect(container.querySelector('nav[aria-label="breadcrumb"]')).toBeNull();
  });
});
