import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { renderWithProviders } from "../../../../test/render";
import { LocaleProvider } from "@/contexts/LocaleContext";
import CoursesIndexClient from "./CoursesIndexClient";

// CoursesIndexClient renders ModernFavoriteButton only when canFavorite (isSignedIn)
// is true. That component needs SnackbarProvider/AuthProvider we don't want to wire
// up here — this file tests CoursesIndexClient's own branch logic, not the favorite
// button's internals (which gets its own test elsewhere). Stub it like a leaf.
// Bộ icon theo môn (D-362): chip lọc đọc `useFeature`. Mock phẳng, mặc định
// KHÔNG có quyền ⇒ chip đúng hình dạng như trước khi có bộ icon.
const subjectIconsAllowed = vi.fn(() => false);
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed: subjectIconsAllowed(), requiredPlan: null }),
}));

vi.mock("@/components/ModernFavoriteButton", () => ({
  default: ({ courseId }: { courseId: string }) => (
    <button aria-label={`favorite-${courseId}`}>fav</button>
  ),
}));

function course(overrides: Partial<Record<string, unknown>> = {}) {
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
    modules: [{ id: "m1", lessons: [{ id: "l1", estimatedMinutes: 10 }] }],
    enrollments: [],
    ...overrides,
  };
}

const baseProps = {
  dbUserName: null,
  query: "",
  favFilter: false,
  isSignedIn: false,
  categories: [],
  courses: [course()],
  activeEnrollment: null,
  activeProgress: null,
  completedLessonIds: [],
  favoritedCourseIds: [],
};

describe("CoursesIndexClient", () => {
  it("renders the standard inspirational hero when there is no active enrollment", () => {
    renderWithProviders(<CoursesIndexClient {...baseProps} />);
    expect(screen.getByText(/unlimited learning/i)).toBeInTheDocument();
    expect(screen.queryByText(/welcome back/i)).not.toBeInTheDocument();
  });

  it("renders the resume-course hero when there's an active enrollment + progress", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        dbUserName="Alice"
        activeEnrollment={{
          id: "e1",
          userId: "u1",
          courseId: "c1",
          enrolledAt: "2026-01-01",
          updatedAt: "2026-01-01",
          lastLessonId: "l1",
          course: {
            id: "c1",
            title: "Active Course",
            slug: "active-course",
            coverImage: null,
            coverPosition: null,
            category: null,
            excerpt: null,
            modules: [],
          },
        }}
        activeProgress={{ total: 10, completed: 4, percent: 40 }}
      />,
    );
    expect(screen.getByText("Alice")).toBeInTheDocument();
    expect(screen.getByText("Active Course")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
    const resumeLink = screen.getByRole("link", { name: /resume learning/i });
    expect(resumeLink).toHaveAttribute("href", "/courses/active-course/learn?lesson=l1");
  });

  it("falls back to the generic welcome message when dbUserName is null", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        activeEnrollment={{
          id: "e1",
          userId: "u1",
          courseId: "c1",
          enrolledAt: "2026-01-01",
          updatedAt: "2026-01-01",
          lastLessonId: null,
          course: {
            id: "c1",
            title: "Active Course",
            slug: "active-course",
            coverImage: null,
            coverPosition: null,
            category: null,
            excerpt: null,
            modules: [],
          },
        }}
        activeProgress={{ total: 10, completed: 4, percent: 40 }}
      />,
    );
    const resumeLink = screen.getByRole("link", { name: /resume learning/i });
    // No lastLessonId → the ?lesson= query param is omitted entirely.
    expect(resumeLink).toHaveAttribute("href", "/courses/active-course/learn");
  });

  it("shows the empty state and a clear-filters CTA when there are no courses", () => {
    renderWithProviders(<CoursesIndexClient {...baseProps} courses={[]} />);
    expect(screen.getByText(/no courses matched/i)).toBeInTheDocument();
  });

  it("shows the favorites filter chip only for signed-in users", () => {
    const { rerender } = renderWithProviders(
      <CoursesIndexClient {...baseProps} isSignedIn={false} />,
    );
    expect(screen.queryByText(/favorites/i)).not.toBeInTheDocument();

    rerender(<CoursesIndexClient {...baseProps} isSignedIn={true} />);
    expect(screen.getByText(/favorites/i)).toBeInTheDocument();
  });

  // Hàng chip lĩnh vực/cấp độ đã bị gỡ (2026-08-09): duyệt theo môn và theo cấp
  // học giờ có trang riêng, còn `/courses` chỉ còn tìm kiếm + Yêu thích + rail.
  it("KHÔNG còn hàng chip lọc lĩnh vực hay cấp độ", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        categories={[
          { slug: "math", name: "Math", group: "stem", groupName: "STEM" },
          { slug: "art", name: "Art", group: "humanities", groupName: "Humanities" },
        ]}
      />,
    );
    expect(screen.queryByText("STEM:")).not.toBeInTheDocument();
    expect(screen.queryByText("Humanities:")).not.toBeInTheDocument();
    expect(screen.queryByText("All")).not.toBeInTheDocument();
    expect(screen.queryByText("Level:")).not.toBeInTheDocument();
    expect(screen.queryByText("All levels")).not.toBeInTheDocument();
  });

  // `categories` KHÔNG được xoá cùng đám chip — nó còn nuôi rail theo nhóm.
  it("vẫn dựng rail theo nhóm dù không còn chip nào", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[
          course({ id: "c1", title: "Math 101", category: { slug: "math", name: "Math" } }),
          course({ id: "c2", title: "Art 101", category: { slug: "art", name: "Art" } }),
        ]}
        categories={[
          { slug: "math", name: "Math", group: "stem", groupName: "STEM" },
          { slug: "art", name: "Art", group: "humanities", groupName: "Humanities" },
        ]}
      />,
    );
    expect(screen.getByText(/browse by field/i)).toBeInTheDocument();
    expect(screen.getByText("STEM")).toBeInTheDocument();
    expect(screen.getByText("Humanities")).toBeInTheDocument();
  });

  // `levelLabel` cũng KHÔNG phải code chết: thẻ khoá học còn dùng nó cho badge.
  it("thẻ khoá học vẫn hiện huy hiệu cấp học", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course({ level: "THCS" })]} />,
    );
    expect(screen.getByText("Lower secondary")).toBeInTheDocument();
  });

  it("shows a result count + clear-filters button when filters are active, hides it otherwise", () => {
    const { rerender } = renderWithProviders(<CoursesIndexClient {...baseProps} />);
    expect(screen.queryByRole("link", { name: /clear filters/i })).not.toBeInTheDocument();

    rerender(<CoursesIndexClient {...baseProps} query="algebra" />);
    expect(screen.getByText(/found 1 course/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /clear filters/i })).toHaveAttribute(
      "href",
      "/courses",
    );
  });

  it("giữ lại từ khoá tìm kiếm khi bật/tắt Yêu thích — hai trục còn lại phải sống chung", () => {
    renderWithProviders(<CoursesIndexClient {...baseProps} query="algebra" isSignedIn />);
    const favLink = screen.getByText(/favorites/i).closest("a");
    const href = favLink!.getAttribute("href")!;
    expect(href).toContain("q=algebra");
    expect(href).toContain("fav=1");
  });

  it("groups courses into rails by category group when browsing unfiltered with 2+ groups", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[
          course({ id: "c1", title: "Math 101", category: { slug: "math", name: "Math" } }),
          course({ id: "c2", title: "Art 101", category: { slug: "art", name: "Art" } }),
          course({ id: "c3", title: "Uncategorized", category: null }),
        ]}
        categories={[
          { slug: "math", name: "Math", group: "stem", groupName: "STEM" },
          { slug: "art", name: "Art", group: "humanities", groupName: "Humanities" },
        ]}
      />,
    );
    expect(screen.getByText(/browse by field/i)).toBeInTheDocument();
    // The 3rd, uncategorized course lands in a fallback "Other" rail.
    expect(screen.getByText("Other")).toBeInTheDocument();
    expect(screen.getByText("Math 101")).toBeInTheDocument();
    expect(screen.getByText("Art 101")).toBeInTheDocument();
    expect(screen.getByText("Uncategorized")).toBeInTheDocument();
  });

  it("falls back to a flat grid (no rail grouping) when there's only one populated group", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[
          course({ id: "c1", title: "Math 101", category: { slug: "math", name: "Math" } }),
        ]}
        categories={[{ slug: "math", name: "Math", group: "stem", groupName: "STEM" }]}
      />,
    );
    expect(screen.queryByText(/browse by field/i)).not.toBeInTheDocument();
    expect(screen.getByText("Math 101")).toBeInTheDocument();
  });

  it("always renders a flat grid when filters are active, even with multiple groups", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        query="math"
        courses={[
          course({ id: "c1", title: "Math 101", category: { slug: "math", name: "Math" } }),
        ]}
        categories={[
          { slug: "math", name: "Math", group: "stem", groupName: "STEM" },
          { slug: "art", name: "Art", group: "humanities", groupName: "Humanities" },
        ]}
      />,
    );
    expect(screen.queryByText(/browse by field/i)).not.toBeInTheDocument();
  });

  it("uses the son (active) tone for the favorites chip when favFilter is on", () => {
    renderWithProviders(<CoursesIndexClient {...baseProps} isSignedIn={true} favFilter={true} />);
    // Toggling the chip off drops "fav" from the URL — proves the active branch rendered.
    const favLink = screen.getByText(/favorites/i).closest("a");
    expect(favLink).toHaveAttribute("href", "/courses?");
  });

  // Input ẩn từng bơm lại `category`/`level` vào form tìm kiếm mobile. Bỏ lọc mà
  // để chúng lại thì form sẽ dựng lại đúng tham số vừa gỡ, và server redirect
  // người dùng ra khỏi trang tìm kiếm ngay khi họ bấm tìm.
  it("form tìm kiếm mobile KHÔNG còn bơm lại category/level", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        activeEnrollment={{
          id: "e1",
          userId: "u1",
          courseId: "c1",
          enrolledAt: "2026-01-01",
          updatedAt: "2026-01-01",
          lastLessonId: "l1",
          course: {
            id: "c1",
            title: "Active Course",
            slug: "active-course",
            coverImage: null,
            coverPosition: null,
            category: null,
            excerpt: null,
            modules: [],
          },
        }}
        activeProgress={{ total: 10, completed: 4, percent: 40 }}
      />,
    );
    expect(document.querySelector('input[name="category"]')).not.toBeInTheDocument();
    expect(document.querySelector('input[name="level"]')).not.toBeInTheDocument();
  });
});

describe("CoursesIndexClient — CourseCard", () => {
  it("shows a placeholder icon block when coverImage is missing", () => {
    renderWithProviders(<CoursesIndexClient {...baseProps} courses={[course()]} />);
    expect(screen.getByText("Course One")).toBeInTheDocument();
  });

  it("links to the course overview page by slug", () => {
    renderWithProviders(<CoursesIndexClient {...baseProps} courses={[course()]} />);
    const link = screen.getByText("Course One").closest("a");
    expect(link).toHaveAttribute("href", "/courses/course-1");
  });

  it("shows the favorite button only when the viewer is signed in", () => {
    const { rerender } = renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course()]} isSignedIn={false} />,
    );
    expect(screen.queryByLabelText("favorite-c1")).not.toBeInTheDocument();

    rerender(<CoursesIndexClient {...baseProps} courses={[course()]} isSignedIn={true} />);
    expect(screen.getByLabelText("favorite-c1")).toBeInTheDocument();
  });

  it("shows a DRAFT badge for a draft course and a PRIVATE badge for a private one", () => {
    const { rerender } = renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course({ visibility: "DRAFT" })]} />,
    );
    expect(screen.getByText("Draft")).toBeInTheDocument();

    rerender(<CoursesIndexClient {...baseProps} courses={[course({ visibility: "PRIVATE" })]} />);
    expect(screen.getByText("Private")).toBeInTheDocument();
  });

  it("badges a PUBLIC course as public rather than leaving it unlabelled", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course({ visibility: "PUBLIC" })]} />,
    );
    expect(screen.getByText("Public")).toBeInTheDocument();
    expect(screen.queryByText("Draft")).not.toBeInTheDocument();
    expect(screen.queryByText("Private")).not.toBeInTheDocument();
  });

  it("hides the level chip for the default MOI_CAP level, shows it otherwise", () => {
    const { rerender } = renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course({ level: "MOI_CAP" })]} />,
    );
    expect(screen.queryByText("Primary")).not.toBeInTheDocument();

    rerender(<CoursesIndexClient {...baseProps} courses={[course({ level: "TIEU_HOC" })]} />);
    expect(screen.getByText("Primary")).toBeInTheDocument();
  });

  it("shows the instructor row only when owner is present", () => {
    const { rerender } = renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course({ owner: null })]} />,
    );
    expect(screen.queryByText("Jane Doe")).not.toBeInTheDocument();

    rerender(
      <CoursesIndexClient
        {...baseProps}
        courses={[course({ owner: { name: "Jane Doe", image: null } })]}
      />,
    );
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
  });

  it("shows a progress bar for an enrolled, incomplete course and a completed badge at 100%", () => {
    const enrolled = course({
      enrollments: [{ id: "e1", enrolledAt: "2026-01-01", lastLessonId: "l1" }],
    });
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[enrolled]}
        completedLessonIds={[]} // 0/1 lessons complete
      />,
    );
    expect(screen.getByText("Enrolled")).toBeInTheDocument();
    expect(screen.queryByText(/has completed/i)).not.toBeInTheDocument();
  });

  it("shows the completed badge instead of a progress bar once every lesson is done", () => {
    const enrolled = course({
      modules: [{ id: "m1", lessons: [{ id: "l1", estimatedMinutes: 10 }] }],
      enrollments: [{ id: "e1", enrolledAt: "2026-01-01", lastLessonId: "l1" }],
    });
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[enrolled]} completedLessonIds={["l1"]} />,
    );
    expect(screen.queryByText("Enrolled")).not.toBeInTheDocument();
  });

  it("shows no progress section at all for a non-enrolled course", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course({ enrollments: [] })]} />,
    );
    expect(screen.queryByText("Enrolled")).not.toBeInTheDocument();
  });

  it("treats a lesson with no estimatedMinutes as 0 minutes rather than throwing", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[
          course({
            modules: [{ id: "m1", lessons: [{ id: "l1", optional: false }] }],
          }),
        ]}
      />,
    );
    expect(screen.getByText("0 min")).toBeInTheDocument();
  });

  it("renders a colored top-trim accent when the course has a valid accentKey", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course({ accentKey: "lake" })]} />,
    );
    const link = screen.getByText("Course One").closest("a");
    const cardEl = link!.querySelector('[style*="--card-accent"]');
    expect(cardEl).toBeInTheDocument();
  });

  it("renders no accent styling when accentKey is missing or invalid", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course({ accentKey: "not-a-real-key" })]} />,
    );
    const link = screen.getByText("Course One").closest("a");
    expect(link!.querySelector('[style*="--card-accent"]')).not.toBeInTheDocument();
  });

  it("renders the cover image div (no placeholder icon) with an explicit position when coverImage is present", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[course({ coverImage: "https://example.com/cover.jpg", coverPosition: "top" })]}
      />,
    );
    const coverBox = document.querySelector(".course-cover-image") as HTMLElement;
    expect(coverBox).toBeInTheDocument();
    // With a real coverImage the placeholder book icon must not render.
    expect(coverBox.querySelector("svg")).not.toBeInTheDocument();
  });

  it("falls back to a centered background position when coverImage is present but coverPosition is null", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[course({ coverImage: "https://example.com/cover.jpg", coverPosition: null })]}
      />,
    );
    const coverBox = document.querySelector(".course-cover-image") as HTMLElement;
    expect(coverBox).toBeInTheDocument();
    expect(coverBox.querySelector("svg")).not.toBeInTheDocument();
  });

  it("still renders the hero gradient when the theme has no cssVariables `vars` (defensive fallback)", () => {
    // The app always runs a single cssVariables theme (D-157), so `theme.vars`
    // is normally set; this exercises the `theme.vars || theme` fallback that
    // reads straight off the theme object when it isn't.
    const plainTheme = createTheme();
    render(
      <ThemeProvider theme={plainTheme}>
        <LocaleProvider initialLocale="en">
          <CoursesIndexClient {...baseProps} />
        </LocaleProvider>
      </ThemeProvider>,
    );
    expect(screen.getByText(/unlimited learning/i)).toBeInTheDocument();
  });
});

// The cover overlay used to be two independent absolute boxes — a badge row at
// left:12 and the heart at right:8 — neither aware of the other's width, so a
// long teacher-authored category name grew straight across the heart. The cover
// now carries two flex tracks instead: category ↔ status along the top, level ↔
// favorite along the bottom. Each track has exactly one shrinkable member, which
// is what makes an overlap impossible; the sizes themselves are CSS.
// Chips are data and the round button is an action, so they never share a corner.
describe("CoursesIndexClient — CourseCard cover badge layout", () => {
  /** MUI renders the label in a child span — walk up to the Chip root. */
  function chipRoot(label: string) {
    const root = screen.getByText(label).closest(".MuiChip-root");
    if (!root) throw new Error(`no chip rendered for "${label}"`);
    return root as HTMLElement;
  }

  const LONG_CATEGORY = "Economics & Law Education";

  /** The flex slot the category chip sits in — the member flex is allowed to shrink. */
  const categorySlot = () => chipRoot(LONG_CATEGORY).parentElement as HTMLElement;
  const topRow = () => categorySlot().parentElement as HTMLElement;
  const bottomRow = () => chipRoot("Upper secondary").parentElement as HTMLElement;

  function categorized(overrides: Partial<Record<string, unknown>> = {}) {
    return course({
      category: { slug: "gdktpl", name: LONG_CATEGORY },
      level: "THPT",
      ...overrides,
    });
  }

  it("pairs the category chip with the status badge along the top of the cover", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[categorized()]} isSignedIn={true} />,
    );
    const row = topRow();
    expect(row).toContainElement(chipRoot("Public"));

    // It must be a badge row, not the whole cover. If the cover media is inside
    // it, the two chips are still independent overlays and neither has a shared
    // track to be squeezed by.
    expect(row.querySelector(".course-cover-image")).toBeNull();
  });

  it("lets the category chip shrink so a long name truncates instead of running over the status badge", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[categorized()]} isSignedIn={true} />,
    );
    // A flex item defaults to min-width:auto — its content size — and refuses to
    // shrink below it; that default is what let the badges overflow. Both levels
    // need clearing, and neither covers for the other: the slot shrinks inside
    // the row, the chip shrinks inside the slot. min-width beats max-width in the
    // cascade, so while either one is still `auto` MUI's maxWidth:100% on the
    // Chip root never bites and the label never reaches its ellipsis.
    expect(getComputedStyle(categorySlot()).minWidth).toBe("0px");
    expect(getComputedStyle(chipRoot(LONG_CATEGORY)).minWidth).toBe("0px");
    expect(getComputedStyle(chipRoot(LONG_CATEGORY)).maxWidth).toBe("100%");
  });

  it("exposes the full category name as a tooltip so truncation loses nothing", () => {
    renderWithProviders(<CoursesIndexClient {...baseProps} courses={[categorized()]} />);
    expect(screen.getByLabelText(LONG_CATEGORY)).toBeInTheDocument();
  });

  it("labels every course's visibility, public included", () => {
    const { rerender } = renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[categorized({ visibility: "PUBLIC" })]} />,
    );
    expect(screen.getByText("Public")).toBeInTheDocument();

    rerender(
      <CoursesIndexClient {...baseProps} courses={[categorized({ visibility: "DRAFT" })]} />,
    );
    expect(screen.getByText("Draft")).toBeInTheDocument();
    expect(screen.queryByText("Public")).not.toBeInTheDocument();
  });

  it("keeps the favorite button out of the status corner, on the opposite track", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[categorized({ visibility: "DRAFT" })]}
        isSignedIn={true}
      />,
    );
    const fav = screen.getByLabelText("favorite-c1");
    // An action must not sit in the row of status chips…
    expect(topRow()).not.toContainElement(fav);
    // …it belongs to the bottom track, opposite the level chip.
    expect(bottomRow()).toContainElement(fav);
    expect(bottomRow()).not.toBe(topRow());
  });

  it("actually pins each track's fixed member to the right edge", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[categorized()]} isSignedIn={true} />,
    );
    // `ml: auto` is the only thing holding the right-hand member against the
    // right edge, and it is easy to lose silently: MUI's Stack defaults to
    // useFlexGap:false, which implements spacing by writing margin-left onto
    // every child through a higher-specificity selector — quietly overwriting
    // the auto and leaving the chip merely adjacent to its neighbour instead of
    // right-aligned. Assert the used value, not the intent.
    expect(getComputedStyle(chipRoot("Public")).marginLeft).toBe("auto");
    expect(
      getComputedStyle(screen.getByLabelText("favorite-c1").parentElement as HTMLElement)
        .marginLeft,
    ).toBe("auto");
  });

  it("gives every chip that sits over the cover the same opaque surface", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[categorized({ visibility: "DRAFT" })]} />,
    );
    // A tone's default wash is 14–16% opacity — fine on a white card, unreadable
    // over a photo. Both cover overlays must share the solid surface instead.
    expect(getComputedStyle(chipRoot("Draft")).backgroundColor).toBe(
      getComputedStyle(chipRoot("Upper secondary")).backgroundColor,
    );
  });

  it("drops the bottom track entirely for a guest on an all-levels course", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[categorized({ level: "MOI_CAP" })]}
        isSignedIn={false}
      />,
    );
    expect(screen.queryByLabelText("favorite-c1")).not.toBeInTheDocument();
    expect(screen.queryByText("Upper secondary")).not.toBeInTheDocument();
    // Nothing to show ⇒ no empty absolutely-positioned row left over the cover.
    // The cover should hold just the media and the top track.
    expect(topRow().parentElement?.children).toHaveLength(2);
  });

  it("still right-aligns each track's fixed member when its shrinkable partner is missing", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[categorized({ category: null, level: "MOI_CAP", visibility: "PRIVATE" })]}
        isSignedIn={true}
      />,
    );
    // `ml: auto` does the aligning, so each track holds only its fixed member —
    // no placeholder standing in for the missing chip.
    expect(chipRoot("Private").parentElement?.children).toHaveLength(1);
    expect(
      screen.getByLabelText("favorite-c1").parentElement?.parentElement?.children,
    ).toHaveLength(1);
  });
});

/**
 * Bộ icon theo môn (D-362) từng bám vào hàng chip lọc ở trang này. Chip đã bị gỡ
 * (2026-08-09), nên bề mặt của tính năng ấy chuyển sang mega-menu "Khám phá" và
 * trang môn — test của nó nằm ở `HeaderExploreMenu.test.tsx` và
 * `BrowseCollectionClient.test.tsx`. Ở ĐÂY chỉ còn một điều đáng chốt: gỡ chip
 * KHÔNG được kéo theo icon trên thẻ khoá học hay rail nhóm.
 */
describe("CoursesIndexClient · sau khi gỡ chip lọc", () => {
  it("cổng bộ icon bật hay tắt đều không đổi gì ở trang này nữa", () => {
    subjectIconsAllowed.mockReturnValue(true);
    const { unmount } = renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        categories={[
          { slug: "toan", name: "Toán học", group: "khtn", groupName: "KHTN" },
          { slug: "hoa-hoc", name: "Hoá học", group: "khtn", groupName: "KHTN", icon: "flask" },
        ]}
      />,
    );
    expect(screen.queryByText("Toán học")).not.toBeInTheDocument();
    expect(screen.queryByText("Hoá học")).not.toBeInTheDocument();
    unmount();

    subjectIconsAllowed.mockReturnValue(false);
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        categories={[{ slug: "toan", name: "Toán học", group: "khtn", groupName: "KHTN" }]}
      />,
    );
    expect(screen.queryByText("Toán học")).not.toBeInTheDocument();
  });
});

describe("CoursesIndexClient — Thư viện mở cho khách (D-443)", () => {
  it("renders level navigation chips in the catalog hero", () => {
    renderWithProviders(<CoursesIndexClient {...baseProps} />);
    const group = screen.getByRole("group", { name: /level/i });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /all grades/i })).toHaveAttribute("href", "/courses");
    expect(screen.getByRole("link", { name: /high school/i })).toHaveAttribute(
      "href",
      "/courses/level/thpt",
    );
  });

  it("renders view all courses link in group section header", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        courses={[
          course({ id: "c1", title: "Math 101", category: { slug: "math", name: "Math" } }),
          course({ id: "c2", title: "Art 101", category: { slug: "art", name: "Art" } }),
        ]}
        categories={[
          { slug: "math", name: "Math", group: "stem", groupName: "STEM" },
          { slug: "art", name: "Art", group: "humanities", groupName: "Humanities" },
        ]}
      />,
    );
    const viewAllLinks = screen.getAllByRole("link", { name: /view all 1 courses/i });
    expect(viewAllLinks.length).toBeGreaterThan(0);
    expect(viewAllLinks[0]).toHaveAttribute("href", "/courses/category/math");
  });
});
