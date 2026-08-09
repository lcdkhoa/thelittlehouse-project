import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import BrowseCollectionClient from "./BrowseCollectionClient";

// Bộ icon môn (D-362) đọc `useFeature`; mặc định KHÔNG có quyền.
const subjectIconsAllowed = vi.fn(() => false);
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed: subjectIconsAllowed(), requiredPlan: null }),
}));

// Nút yêu thích cần Snackbar/Auth provider mà file này không kiểm; stub như lá.
vi.mock("@/components/ModernFavoriteButton", () => ({
  default: ({ courseId }: { courseId: string }) => (
    <button aria-label={`favorite-${courseId}`}>fav</button>
  ),
}));

function course(overrides: Record<string, unknown> = {}) {
  return {
    id: "c1",
    slug: "course-1",
    title: "Course One",
    excerpt: "An excerpt",
    coverImage: null,
    coverPosition: null,
    category: null,
    level: "MOI_CAP",
    tags: [],
    accentKey: null,
    visibility: "PUBLIC",
    sortOrder: 0,
    createdAt: "2026-01-01",
    updatedAt: "2026-01-01",
    owner: null,
    modules: [{ id: "m1", lessons: [{ id: "l1", optional: false, estimatedMinutes: 10 }] }],
    enrollments: [],
    ...overrides,
  };
}

const baseProps = {
  eyebrow: "Natural Sciences",
  title: "Physics",
  emptyDescription: "Nothing here yet.",
  courses: [course()],
  completedLessonIds: [],
  favoritedCourseIds: [],
  isSignedIn: false,
};

describe("BrowseCollectionClient", () => {
  it("hiện tiêu đề bộ sưu tập và thẻ khoá học", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} />);
    expect(screen.getByRole("heading", { name: "Physics" })).toBeInTheDocument();
    expect(screen.getByText("Course One")).toBeInTheDocument();
  });

  it("bộ sưu tập RỖNG vẫn dựng trang có tiêu đề — không phải màn hình trắng, không phải 404", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} courses={[]} />);
    expect(screen.getByRole("heading", { name: "Physics" })).toBeInTheDocument();
    expect(screen.getByText("Nothing here yet.")).toBeInTheDocument();
  });

  it("rỗng ⇒ có lối thoát về danh mục, không để người dùng mắc kẹt", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} courses={[]} />);
    expect(screen.getByRole("link", { name: /browse all courses/i })).toHaveAttribute(
      "href",
      "/courses",
    );
  });

  it("luôn có đường quay lại danh mục trên breadcrumb", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} />);
    const backLinks = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("href") === "/courses");
    expect(backLinks.length).toBeGreaterThan(0);
  });

  it("khách chưa đăng nhập KHÔNG thấy nút yêu thích", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} isSignedIn={false} />);
    expect(screen.queryByLabelText("favorite-c1")).not.toBeInTheDocument();
  });

  it("đã đăng nhập THÌ thấy nút yêu thích", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} isSignedIn />);
    expect(screen.getByLabelText("favorite-c1")).toBeInTheDocument();
  });

  it("thẻ trỏ đúng khoá học", () => {
    renderWithProviders(<BrowseCollectionClient {...baseProps} />);
    expect(screen.getByRole("link", { name: /Course One/ })).toHaveAttribute(
      "href",
      "/courses/course-1",
    );
  });

  it("không có quyền bộ icon ⇒ không dựng icon môn", () => {
    subjectIconsAllowed.mockReturnValue(false);
    const { container } = renderWithProviders(
      <BrowseCollectionClient {...baseProps} iconSlug="vat-ly" />,
    );
    expect(container.querySelector('[data-testid="browse-subject-icon"]')).toBeNull();
  });

  it("có quyền bộ icon ⇒ dựng icon môn", () => {
    subjectIconsAllowed.mockReturnValue(true);
    const { container } = renderWithProviders(
      <BrowseCollectionClient {...baseProps} iconSlug="vat-ly" />,
    );
    expect(container.querySelector('[data-testid="browse-subject-icon"]')).not.toBeNull();
    subjectIconsAllowed.mockReturnValue(false);
  });
});
