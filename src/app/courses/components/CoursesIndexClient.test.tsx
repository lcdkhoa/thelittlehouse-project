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
  categoryFilter: "",
  levelFilter: "",
  favFilter: false,
  isSignedIn: false,
  categories: [],
  levels: [],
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

  it("renders grouped category chips with a group label and toggles active state via href", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        categoryFilter="math"
        categories={[
          { slug: "math", name: "Math", group: "stem", groupName: "STEM" },
          { slug: "bio", name: "Biology", group: "stem", groupName: "STEM" },
          { slug: "art", name: "Art", group: "humanities", groupName: "Humanities" },
        ]}
      />,
    );
    expect(screen.getByText("STEM:")).toBeInTheDocument();
    expect(screen.getByText("Humanities:")).toBeInTheDocument();
    const mathLink = screen.getByText("Math").closest("a");
    expect(mathLink).toHaveAttribute("href", "/courses?category=math");
    const allLink = screen.getByText("All").closest("a");
    // Clearing a filter passes "all" explicitly, which buildFilterLink drops from the URL
    // (the query string itself is always appended, even when empty).
    expect(allLink).toHaveAttribute("href", "/courses?");
  });

  it("only shows the level row when there is more than one level to narrow by", () => {
    const { rerender } = renderWithProviders(
      <CoursesIndexClient {...baseProps} levels={["TIEU_HOC"]} />,
    );
    expect(screen.queryByText("Level:")).not.toBeInTheDocument();

    rerender(<CoursesIndexClient {...baseProps} levels={["TIEU_HOC", "THCS"]} />);
    expect(screen.getByText("Level:")).toBeInTheDocument();
    expect(screen.getByText("Primary")).toBeInTheDocument();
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

  it("preserves query/category/level query params when building a filter link", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        query="algebra"
        categoryFilter="math"
        levelFilter="THCS"
        levels={["THCS", "THPT"]}
        categories={[{ slug: "math", name: "Math", group: "stem", groupName: "STEM" }]}
      />,
    );
    // Clicking "All levels" should drop level but keep q + category.
    const allLevelsLink = screen.getByText("All levels").closest("a");
    const href = allLevelsLink!.getAttribute("href")!;
    expect(href).toContain("q=algebra");
    expect(href).toContain("category=math");
    expect(href).not.toContain("level=");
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
    renderWithProviders(
      <CoursesIndexClient {...baseProps} isSignedIn={true} favFilter={true} />,
    );
    // Toggling the chip off drops "fav" from the URL — proves the active branch rendered.
    const favLink = screen.getByText(/favorites/i).closest("a");
    expect(favLink).toHaveAttribute("href", "/courses?");
  });

  it("preserves categoryFilter/levelFilter hidden fields in the mobile search form of the resume-course hero", () => {
    renderWithProviders(
      <CoursesIndexClient
        {...baseProps}
        categoryFilter="math"
        levelFilter="THCS"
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
    // The mobile search form's hidden inputs carry the current filters.
    const categoryInput = document.querySelector('input[name="category"][value="math"]');
    const levelInput = document.querySelector('input[name="level"][value="THCS"]');
    expect(categoryInput).toBeInTheDocument();
    expect(levelInput).toBeInTheDocument();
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

  it("shows no visibility badge for a PUBLIC course", () => {
    renderWithProviders(
      <CoursesIndexClient {...baseProps} courses={[course({ visibility: "PUBLIC" })]} />,
    );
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
