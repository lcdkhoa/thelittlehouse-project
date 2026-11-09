import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "./CourseEditor";

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => routerMock,
}));

const searchParamsMock = vi.hoisted(() => ({
  current: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: vi.fn(() => "/"),
  useSearchParams: () => searchParamsMock.current,
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({
    planKey: "free",
    isAdmin: false,
    has: () => true,
    valueOf: () => undefined,
    requiredPlanFor: () => null,
    openUpgrade: vi.fn(),
  }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
  useLimit: () => 999,
  useFeatureValue: () => "",
  EntitlementProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => true,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function courseFixture(overrides: Record<string, unknown> = {}): SafeCourseDetail {
  return {
    id: "c1",
    title: "Khoá học mẫu",
    slug: "khoa-hoc-mau",
    excerpt: "",
    description: null,
    coverImage: null,
    coverPosition: null,
    categoryId: null,
    level: "BEGINNER",
    tags: [],
    visibility: "DRAFT",
    ownerId: null,
    accentKey: null,
    outcomes: [],
    seriesId: null,
    seriesOrder: 0,
    modules: [
      {
        id: "m1",
        title: "Chương 1",
        sortOrder: 0,
        locked: false,
        lockReasons: [],
        hasPassword: false,
        availableFrom: null,
        availableUntil: null,
        sections: [],
        lessons: [
          {
            id: "l1",
            title: "Bài 1",
            type: "READING",
            sortOrder: 0,
            optional: false,
            estimatedMinutes: null,
            sectionId: null,
            locked: false,
            lockReasons: [],
            hasPassword: false,
            availableFrom: null,
            availableUntil: null,
          },
        ],
      },
      {
        id: "m2",
        title: "Chương 2",
        sortOrder: 1,
        locked: false,
        lockReasons: [],
        hasPassword: false,
        availableFrom: null,
        availableUntil: null,
        sections: [],
        lessons: [],
      },
    ],
    ...overrides,
  } as unknown as SafeCourseDetail;
}

function renderEditor(
  course: SafeCourseDetail = courseFixture(),
  readiness: LessonReadiness | null = null,
  activeClassCount = 0,
) {
  return renderWithProviders(
    withSnackbar(
      <CourseEditor
        course={course}
        readiness={readiness}
        categories={[]}
        activeClassCount={activeClassCount}
      />,
    ),
    { locale: "vi" },
  );
}

describe("CourseEditor author bar & ?add= query (Task 5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsMock.current = new URLSearchParams();
  });

  it("phần tử gốc có thẻ main", () => {
    renderEditor();
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("không còn breadcrumb cũ", () => {
    renderEditor();
    expect(screen.queryByRole("navigation", { name: /breadcrumb/i })).not.toBeInTheDocument();
  });

  it("nút Công khai chỉ hiện cho chủ khoá DRAFT", () => {
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: null }));
    expect(screen.getByRole("button", { name: "Công khai khoá" })).toBeInTheDocument();

    cleanup();
    renderEditor(courseFixture({ visibility: "PUBLIC", ownerId: null }));
    expect(screen.queryByRole("button", { name: "Công khai khoá" })).not.toBeInTheDocument();

    cleanup();
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: "someone-else" }));
    expect(screen.queryByRole("button", { name: "Công khai khoá" })).not.toBeInTheDocument();
  });

  it("?add=module mở hộp thoại thêm chương và xoá query bằng history.replaceState", () => {
    const replaceStateSpy = vi.spyOn(window.history, "replaceState");
    searchParamsMock.current = new URLSearchParams("add=module");
    renderEditor();

    expect(screen.getByRole("heading", { name: "Thêm chương" })).toBeInTheDocument();
    expect(replaceStateSpy).toHaveBeenCalledWith(null, "", "/teach/courses/c1");
    replaceStateSpy.mockRestore();
  });

  it("?add=lesson&module=m2 mở hộp thoại thêm bài gắn với m2 và xoá query bằng history.replaceState", async () => {
    const replaceStateSpy = vi.spyOn(window.history, "replaceState");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { id: "new-lesson" } }),
    } as Response);

    searchParamsMock.current = new URLSearchParams("add=lesson&module=m2");
    renderEditor();

    expect(screen.getByRole("heading", { name: /Thêm bài/i })).toBeInTheDocument();
    expect(replaceStateSpy).toHaveBeenCalledWith(null, "", "/teach/courses/c1");

    fireEvent.change(screen.getByLabelText(/Tiêu đề/i), { target: { value: "Bài của chương 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Thêm bài" }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/modules/m2/lessons",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            title: "Bài của chương 2",
            type: "READING",
            sortOrder: 0,
            sectionId: null,
          }),
        }),
      );
    });

    fetchSpy.mockRestore();
    replaceStateSpy.mockRestore();
  });

  it("?add=lesson&module=la không mở hộp thoại nào và vẫn xoá query bằng history.replaceState", () => {
    const replaceStateSpy = vi.spyOn(window.history, "replaceState");
    searchParamsMock.current = new URLSearchParams("add=lesson&module=la");
    renderEditor();

    expect(screen.queryByRole("heading", { name: /Thêm bài/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Thêm chương" })).not.toBeInTheDocument();
    expect(replaceStateSpy).toHaveBeenCalledWith(null, "", "/teach/courses/c1");
    replaceStateSpy.mockRestore();
  });
});
