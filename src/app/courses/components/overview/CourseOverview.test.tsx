import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { renderWithProviders as renderBase } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CourseOverview from "./CourseOverview";
import type { OverviewData } from "./types";

vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

// EnrollCta owns its own 5-state enroll/unenroll flow with fetch calls and
// dialogs — covered in its own test suite. Stub it here so this suite stays
// focused on CourseOverview's single-page vertical composition (D-443).
vi.mock("./EnrollCta", () => ({
  default: ({ enrolled, shareToken }: { enrolled: boolean; shareToken?: string | null }) => (
    <div>
      <span>enroll-cta:{String(enrolled)}</span>
      {shareToken ? <span>share:{shareToken}</span> : null}
    </div>
  ),
}));

function renderWithProviders(ui: ReactElement) {
  return renderBase(<SnackbarProvider>{ui}</SnackbarProvider>, { locale: "en" });
}

function overview(overrides: Partial<OverviewData> = {}): OverviewData {
  return {
    course: {
      id: "c1",
      slug: "course-1",
      title: "Intro to Algebra",
      excerpt: "Learn the basics",
      description: "Full description here",
      outcomes: [],
      coverImage: null,
      coverPosition: null,
      category: null,
      level: "MOI_CAP",
      tags: [],
      accentKey: null,
      visibility: "PUBLIC",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    instructor: null,
    stats: { moduleCount: 3, lessonCount: 10, totalMinutes: 0 },
    isOwnerOrAdmin: false,
    enrolled: false,
    favorited: false,
    resumeLessonId: null,
    progress: null,
    canUnenroll: false,
    modules: [],
    series: null,
    ...overrides,
  };
}

const baseProps = { data: overview(), isAuthenticated: false, viewerRole: null as string | null };

describe("CourseOverview — hero", () => {
  it("renders the title, excerpt, and breadcrumb", () => {
    renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.getByRole("heading", { level: 1, name: "Intro to Algebra" })).toBeInTheDocument();
    expect(screen.getByText("Learn the basics")).toBeInTheDocument();
    expect(screen.getByText("Courses")).toBeInTheDocument(); // breadcrumb crumb
  });

  it("shows a visibility chip for DRAFT/PRIVATE, none for PUBLIC", () => {
    const { rerender } = renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({ course: { ...overview().course, visibility: "DRAFT" } })}
      />,
    );
    expect(screen.getByText("Draft")).toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <CourseOverview {...baseProps} data={overview()} />
      </SnackbarProvider>,
    );
    expect(screen.queryByText("Draft")).not.toBeInTheDocument();
    expect(screen.queryByText("Private")).not.toBeInTheDocument();
  });

  it("shows the instructor row in hero meta only when an instructor is present", () => {
    const { rerender } = renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.queryByRole("link", { name: "Ms. Lan" })).not.toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <CourseOverview
          {...baseProps}
          data={overview({ instructor: { id: "u1", name: "Ms. Lan", image: null, bio: null } })}
        />
      </SnackbarProvider>,
    );
    const links = screen.getAllByRole("link", { name: "Ms. Lan" });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]).toHaveAttribute("href", "/instructor/u1");
  });

  it("shows the favorite button only when the viewer is authenticated", () => {
    const { rerender } = renderWithProviders(
      <CourseOverview {...baseProps} isAuthenticated={false} />,
    );
    expect(screen.queryByRole("button", { name: /favorite/i })).not.toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <CourseOverview {...baseProps} isAuthenticated />
      </SnackbarProvider>,
    );
    expect(screen.getByRole("button", { name: /favorite/i })).toBeInTheDocument();
  });

  it("passes enrolled state and shareToken through to the enroll CTA", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        shareToken="guest-tok-123"
        data={overview({ enrolled: true })}
      />,
    );
    expect(screen.getByText("enroll-cta:true")).toBeInTheDocument();
    expect(screen.getByText("share:guest-tok-123")).toBeInTheDocument();
  });
});

describe("CourseOverview — metadata & stats", () => {
  it("hides the duration stat when totalMinutes is 0", () => {
    renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.queryByText(/hours/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/mins/i)).not.toBeInTheDocument();
  });

  it("shows the duration stat when totalMinutes > 0", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({ stats: { moduleCount: 1, lessonCount: 1, totalMinutes: 45 } })}
      />,
    );
    expect(screen.getByText(/45 min/i)).toBeInTheDocument();
  });

  it("shows category chip when the course has one", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          course: {
            ...overview().course,
            category: { slug: "math", name: "Math", group: "stem", groupName: "STEM" },
          },
        })}
      />,
    );
    expect(screen.getAllByText("Math").length).toBeGreaterThan(0);
  });

  it("renders aside dl metadata list (level, language, certificate)", () => {
    renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.getByText("Level")).toBeInTheDocument();
    expect(screen.getByText("Language")).toBeInTheDocument();
    expect(screen.getByText("Certificate")).toBeInTheDocument();
  });
});

describe("CourseOverview — single vertical page layout (no tabs, D-443)", () => {
  it("renders curriculum ledger section and about section without tab buttons", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          modules: [
            {
              id: "m1",
              title: "Chapter 1: Basics",
              summary: "Basic concepts",
              sections: [],
              lessons: [],
            },
          ],
        })}
      />,
    );
    // No tab buttons exist
    expect(screen.queryByRole("button", { name: "About" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Content" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Courses" })).not.toBeInTheDocument();

    // Curriculum section and About section are both rendered vertically
    expect(screen.getByRole("heading", { level: 2, name: "Curriculum" })).toBeInTheDocument();
    expect(screen.getByText("Chapter 1: Basics")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 2, name: "About this course" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Full description here")).toBeInTheDocument();
  });

  it("renders series section when series carries >1 courses", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          series: {
            id: "s1",
            slug: "series-1",
            title: "Math Series",
            excerpt: null,
            courses: [
              {
                id: "c1",
                slug: "course-1",
                title: "A",
                excerpt: "",
                coverImage: null,
                coverPosition: null,
                level: "MOI_CAP",
                seriesOrder: 0,
              },
              {
                id: "c2",
                slug: "course-2",
                title: "B",
                excerpt: "",
                coverImage: null,
                coverPosition: null,
                level: "MOI_CAP",
                seriesOrder: 1,
              },
            ],
          },
        })}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: /Series: Math Series/i }),
    ).toBeInTheDocument();
  });

  it("does not render series section when series has only 1 course", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          series: {
            id: "s1",
            slug: "series-1",
            title: "Solo",
            excerpt: null,
            courses: [
              {
                id: "c1",
                slug: "course-1",
                title: "A",
                excerpt: "",
                coverImage: null,
                coverPosition: null,
                level: "MOI_CAP",
                seriesOrder: 0,
              },
            ],
          },
        })}
      />,
    );
    expect(screen.queryByRole("heading", { level: 2, name: /Series:/i })).not.toBeInTheDocument();
  });

  it("shows an outcomes card only when the course has outcomes", () => {
    const { rerender } = renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.queryByText("What you'll learn")).not.toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <CourseOverview
          {...baseProps}
          data={overview({ course: { ...overview().course, outcomes: ["Solve equations"] } })}
        />
      </SnackbarProvider>,
    );
    expect(screen.getByText("What you'll learn")).toBeInTheDocument();
    expect(screen.getByText("Solve equations")).toBeInTheDocument();
  });

  it("shows tags only when the course has tags", () => {
    const { rerender } = renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.queryByText("Tags")).not.toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <CourseOverview
          {...baseProps}
          data={overview({ course: { ...overview().course, tags: ["algebra"] } })}
        />
      </SnackbarProvider>,
    );
    expect(screen.getByText("Tags")).toBeInTheDocument();
    expect(screen.getByText("algebra")).toBeInTheDocument();
  });

  it("falls back to excerpt when description is null", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          course: { ...overview().course, description: null, excerpt: "Fallback excerpt" },
        })}
      />,
    );
    expect(screen.getAllByText("Fallback excerpt").length).toBeGreaterThan(0);
  });
});

describe("CourseOverview — teacher card", () => {
  it("renders teacher card with profile link only when instructor is present", () => {
    const { rerender } = renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.queryByRole("link", { name: /view teacher profile/i })).not.toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <CourseOverview
          {...baseProps}
          data={overview({
            instructor: { id: "u1", name: "Ms. Lan", image: null, bio: "Loves math" },
          })}
        />
      </SnackbarProvider>,
    );
    const profileLink = screen.getByRole("link", { name: /view teacher profile/i });
    expect(profileLink).toHaveAttribute("href", "/instructor/u1");
    expect(screen.getByText("Loves math")).toBeInTheDocument();
  });
});

describe("CourseOverview — ảnh bìa không tin được (D-460 H2)", () => {
  const coverWith = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLElement>("div")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );

  it("giữ payload trong ngoặc kép của url() nên nó không thành khai báo CSS", () => {
    const { container } = renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          course: {
            ...overview().course,
            coverImage: "https://x.test/a.png);position:fixed;inset:0",
          },
        })}
      />,
    );

    const el = coverWith(container);
    expect(el).toBeTruthy();
    const css = getComputedStyle(el as HTMLElement);
    expect(css.position).not.toBe("fixed");
    expect(css.backgroundImage).toContain('url("https://x.test/a.png);position:fixed;inset:0")');
  });

  it("bỏ ảnh bìa javascript: và rơi về ô bìa gradient", () => {
    const { container } = renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          course: { ...overview().course, coverImage: "javascript:alert(1)" },
        })}
      />,
    );

    for (const el of Array.from(container.querySelectorAll<HTMLElement>("div"))) {
      expect(getComputedStyle(el).backgroundImage).not.toContain("javascript");
    }
  });

  it("không thoát khỏi rule khi coverPosition chứa ngoặc nhọn", () => {
    const { container } = renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          course: {
            ...overview().course,
            coverImage: "https://x.test/a.png",
            coverPosition: "center}body{display:none",
          },
        })}
      />,
    );

    const el = coverWith(container);
    expect(el).toBeTruthy();
    expect(getComputedStyle(document.body).display).not.toBe("none");
    expect(getComputedStyle(el as HTMLElement).backgroundPosition).not.toContain("body");
  });

  it("giữ nguyên background-position hợp lệ", () => {
    const { container } = renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          course: {
            ...overview().course,
            coverImage: "https://x.test/a.png",
            coverPosition: "48% 7%",
          },
        })}
      />,
    );

    const el = coverWith(container);
    expect(el).toBeTruthy();
    expect(getComputedStyle(el as HTMLElement).backgroundPosition).toBe("48% 7%");
  });
});
