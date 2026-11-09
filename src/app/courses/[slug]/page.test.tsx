import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/share-access", () => ({ resolveSharedCourse: vi.fn() }));
vi.mock("@/utils/get-course-overview", () => ({ getCourseOverviewData: vi.fn() }));
vi.mock("@/brands/server", () => ({
  getRequestBrand: vi.fn(async () => ({ id: "nha-nho" })),
}));
vi.mock("@/themes/registry", () => ({
  resolveSkinId: vi.fn(() => "nha-nho"),
}));
vi.mock("@/themes/SkinThemeProvider", () => ({
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../components/overview/CourseOverview", () => ({
  default: (props: unknown) => (
    <div data-testid="course-overview" data-props={JSON.stringify(props)} />
  ),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn((url: string) => {
    const err = new Error("NEXT_REDIRECT");
    (err as unknown as { digest: string; url: string }).url = url;
    throw err;
  }),
}));

import CourseOverviewPage, { generateMetadata } from "./page";
import { getCurrentUser } from "@/lib/auth";
import { resolveSharedCourse } from "@/lib/share-access";
import { getCourseOverviewData } from "@/utils/get-course-overview";
import { notFound, redirect } from "next/navigation";

const mockGetCurrentUser = vi.mocked(getCurrentUser);
const mockResolveSharedCourse = vi.mocked(resolveSharedCourse);
const mockGetCourseOverviewData = vi.mocked(getCourseOverviewData);
const mockRedirect = vi.mocked(redirect);
const mockNotFound = vi.mocked(notFound);

const sampleOverviewData = {
  course: {
    id: "c1",
    slug: "math-9",
    title: "Math 9",
    excerpt: "Algebra basics",
    description: "Detailed description",
    outcomes: [],
    coverImage: null,
    coverPosition: null,
    category: null,
    level: "THCS",
    tags: [],
    accentKey: null,
    visibility: "PUBLIC" as const,
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  instructor: null,
  stats: { moduleCount: 1, lessonCount: 5, totalMinutes: 60 },
  isOwnerOrAdmin: false,
  enrolled: false,
  favorited: false,
  resumeLessonId: null,
  progress: null,
  canUnenroll: false,
  modules: [],
  series: null,
  ownerTheme: { themePreset: null },
};

describe("CourseOverviewPage — Guest access & Share (D-443)", () => {
  beforeEach(() => {
    resetPrismaMock();
    vi.clearAllMocks();
    mockGetCurrentUser.mockResolvedValue(null as never);
    mockResolveSharedCourse.mockResolvedValue(null as never);
    mockGetCourseOverviewData.mockResolvedValue(sampleOverviewData as never);
  });

  describe("Compatibility redirect to /learn", () => {
    it("redirects ?lesson= to /learn", async () => {
      await expect(
        CourseOverviewPage({
          params: Promise.resolve({ slug: "math-9" }),
          searchParams: Promise.resolve({ lesson: "l1" }),
        }),
      ).rejects.toThrow("NEXT_REDIRECT");

      expect(mockRedirect).toHaveBeenCalledWith("/courses/math-9/learn?lesson=l1");
    });

    it("redirects ?lesson= and preserves share token", async () => {
      await expect(
        CourseOverviewPage({
          params: Promise.resolve({ slug: "math-9" }),
          searchParams: Promise.resolve({ lesson: "l1", share: "token-abc" }),
        }),
      ).rejects.toThrow("NEXT_REDIRECT");

      expect(mockRedirect).toHaveBeenCalledWith("/courses/math-9/learn?lesson=l1&share=token-abc");
    });
  });

  describe("Guest on PUBLIC course", () => {
    it("renders course overview without shareToken", async () => {
      mockGetCurrentUser.mockResolvedValue(null as never);

      const jsx = await CourseOverviewPage({
        params: Promise.resolve({ slug: "math-9" }),
        searchParams: Promise.resolve({}),
      });

      expect(mockGetCourseOverviewData).toHaveBeenCalledWith("math-9", null, { isShared: false });

      // Inside SkinThemeProvider, CourseOverview receives isAuthenticated: false and shareToken: null
      const courseOverviewChild = (jsx.props as { children: React.ReactElement }).children;
      expect(courseOverviewChild.props.isAuthenticated).toBe(false);
      expect(courseOverviewChild.props.shareToken).toBeNull();
      expect(courseOverviewChild.props.viewerRole).toBeNull();
    });
  });

  describe("Guest on PRIVATE course with valid share token (D-443 Guest #9)", () => {
    it("resolves shared course and renders overview with isShared: true and shareToken", async () => {
      mockGetCurrentUser.mockResolvedValue(null as never);
      mockResolveSharedCourse.mockResolvedValue({ course: { id: "c1" } } as never);
      mockGetCourseOverviewData.mockResolvedValue({
        ...sampleOverviewData,
        course: { ...sampleOverviewData.course, visibility: "PRIVATE" },
      } as never);

      const jsx = await CourseOverviewPage({
        params: Promise.resolve({ slug: "math-9" }),
        searchParams: Promise.resolve({ share: "valid-share-token" }),
      });

      expect(mockResolveSharedCourse).toHaveBeenCalledWith("math-9", "valid-share-token");
      expect(mockGetCourseOverviewData).toHaveBeenCalledWith("math-9", null, { isShared: true });

      const courseOverviewChild = (jsx.props as { children: React.ReactElement }).children;
      expect(courseOverviewChild.props.isAuthenticated).toBe(false);
      expect(courseOverviewChild.props.shareToken).toBe("valid-share-token");
    });
  });

  describe("Guest on PRIVATE course without valid share token", () => {
    it("redirects to login when course exists in DB", async () => {
      mockGetCurrentUser.mockResolvedValue(null as never);
      mockResolveSharedCourse.mockResolvedValue(null as never);
      mockGetCourseOverviewData.mockResolvedValue(null as never);
      prismaMock.course.findUnique.mockResolvedValue({ id: "c1" } as never);

      await expect(
        CourseOverviewPage({
          params: Promise.resolve({ slug: "math-9" }),
          searchParams: Promise.resolve({ share: "invalid-token" }),
        }),
      ).rejects.toThrow("NEXT_REDIRECT");

      expect(mockRedirect).toHaveBeenCalledWith("/login?next=%2Fcourses%2Fmath-9");
    });

    it("triggers notFound when course does not exist", async () => {
      mockGetCurrentUser.mockResolvedValue(null as never);
      mockResolveSharedCourse.mockResolvedValue(null as never);
      mockGetCourseOverviewData.mockResolvedValue(null as never);
      prismaMock.course.findUnique.mockResolvedValue(null as never);

      await expect(
        CourseOverviewPage({
          params: Promise.resolve({ slug: "nonexistent" }),
          searchParams: Promise.resolve({}),
        }),
      ).rejects.toThrow("NEXT_NOT_FOUND");

      expect(mockNotFound).toHaveBeenCalled();
    });
  });

  describe("Authenticated user with share token", () => {
    it("does not treat authenticated user as guest share viewer", async () => {
      const user = { id: "u1", role: "student" as const, name: "Learner" };
      mockGetCurrentUser.mockResolvedValue(user as never);

      const jsx = await CourseOverviewPage({
        params: Promise.resolve({ slug: "math-9" }),
        searchParams: Promise.resolve({ share: "some-share-token" }),
      });

      // Does NOT resolve share token for authenticated users
      expect(mockResolveSharedCourse).not.toHaveBeenCalled();
      expect(mockGetCourseOverviewData).toHaveBeenCalledWith("math-9", user, { isShared: false });

      const courseOverviewChild = (jsx.props as { children: React.ReactElement }).children;
      expect(courseOverviewChild.props.isAuthenticated).toBe(true);
      expect(courseOverviewChild.props.shareToken).toBeNull();
      expect(courseOverviewChild.props.viewerRole).toBe("student");
    });
  });

  describe("generateMetadata", () => {
    it("resolves shared course for guest with share token", async () => {
      mockGetCurrentUser.mockResolvedValue(null as never);
      mockResolveSharedCourse.mockResolvedValue({ course: { id: "c1" } } as never);
      mockGetCourseOverviewData.mockResolvedValue(sampleOverviewData as never);

      const meta = await generateMetadata({
        params: Promise.resolve({ slug: "math-9" }),
        searchParams: Promise.resolve({ share: "token-123" }),
      });

      expect(mockGetCourseOverviewData).toHaveBeenCalledWith("math-9", null, { isShared: true });
      expect(meta.description).toBe("Algebra basics");
    });
  });
});
