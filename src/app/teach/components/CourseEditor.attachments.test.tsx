import { describe, it, expect, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { SafeCourseDetail } from "@/utils/get-course";
import CourseEditor from "./CourseEditor";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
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

vi.mock("./AttachmentManager", () => ({
  default: ({ lessonId }: { lessonId: string | null }) => (
    <div data-testid="attachment-manager" data-lesson={String(lessonId)} />
  ),
}));
vi.mock("./CourseFileHub", () => ({
  default: ({ courseId }: { courseId: string }) => (
    <div data-testid="course-file-hub" data-course={courseId} />
  ),
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

// Cùng khuôn fixture với CourseEditor.test.tsx (không export ở đó, copy y
// nguyên hình dạng). LƯU Ý: CourseEditor KHÔNG có prop `isOwner` — `isOwner`
// tự suy ra nội bộ từ `useAuth()` (mặc định ANONYMOUS, user=null khi test
// không mock) so với `course.ownerId`. `ownerId: null` ⇒ `!course.ownerId` ⇒
// isOwner=true (course chưa có chủ, coi như viewer là chủ).
function courseFixture(overrides: Record<string, unknown> = {}): SafeCourseDetail {
  return {
    id: "c1",
    title: "Đại số 10",
    slug: "dai-so-10",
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
    modules: [],
    ...overrides,
  } as unknown as SafeCourseDetail;
}

function renderEditor(course: SafeCourseDetail) {
  return renderWithProviders(
    withSnackbar(<CourseEditor course={course} readiness={null} categories={[]} />),
    { locale: "en" },
  );
}

describe("CourseEditor — tệp của khoá học", () => {
  it("hiện nút mở drawer tệp (owner-view mặc định của fixture)", () => {
    renderEditor(courseFixture());
    // Nhãn nút = `teach.courseMenu.filesCount`. D-330 đổi "Course files" → "Files",
    // rồi commit `7c647143` (chore: localization) đổi ngược lại "Files" → "Course files".
    expect(screen.getByRole("button", { name: /Course files/ })).toBeInTheDocument();
  });

  it("mở drawer thì CourseFileHub chạy đúng courseId (D-331: thay AttachmentManager)", async () => {
    const user = userEvent.setup();
    renderEditor(courseFixture());
    await user.click(screen.getByRole("button", { name: /Course files/ }));
    const el = await waitFor(() => screen.getByTestId("course-file-hub"));
    expect(el).toHaveAttribute("data-course", "c1");
  });

  it("co-teacher (không phải owner) VẪN thấy nút — quyết định owner 2026-08-05: co-teacher đã ghi được tệp cấp khoá qua API nên không ẩn UI", () => {
    renderEditor(courseFixture({ ownerId: "someone-else" }));
    expect(screen.getByRole("button", { name: /Course files/ })).toBeInTheDocument();
  });
});
