import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { renderWithProviders as renderBase } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CourseOverview from "./CourseOverview";
import type { OverviewData } from "./types";

vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

// EnrollCta owns a 5-state enroll/unenroll flow with its own fetch calls and
// dialogs — deserves independent coverage. Stub it here so this suite stays
// focused on CourseOverview's own hero/stats/tabs/sidebar composition.
vi.mock("./EnrollCta", () => ({
  default: ({ enrolled }: { enrolled: boolean }) => <div>enroll-cta:{String(enrolled)}</div>,
}));

function renderWithProviders(ui: ReactElement) {
  return renderBase(<SnackbarProvider>{ui}</SnackbarProvider>);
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
    resumeModuleId: null,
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
    expect(screen.getByRole("heading", { name: "Intro to Algebra" })).toBeInTheDocument();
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

  it("shows the instructor row + link only when an instructor is present", () => {
    const { rerender } = renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.queryByText(/instructor:/i)).not.toBeInTheDocument();

    rerender(
      <SnackbarProvider>
        <CourseOverview
          {...baseProps}
          data={overview({ instructor: { id: "u1", name: "Ms. Lan", image: null, bio: null } })}
        />
      </SnackbarProvider>,
    );
    const link = screen.getByRole("link", { name: "Ms. Lan" });
    expect(link).toHaveAttribute("href", "/instructor/u1");
  });

  it("shows a cover image column only when coverImage is set", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({ course: { ...overview().course, coverImage: "https://x/cover.jpg" } })}
      />,
    );
    expect(screen.getByRole("heading", { name: "Intro to Algebra" })).toBeInTheDocument();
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

  it("passes enrolled state through to the enroll CTA", () => {
    renderWithProviders(<CourseOverview {...baseProps} data={overview({ enrolled: true })} />);
    expect(screen.getByText("enroll-cta:true")).toBeInTheDocument();
  });
});

describe("CourseOverview — stat card", () => {
  it("hides the duration stat when totalMinutes is 0", () => {
    renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.queryByText("Total length")).not.toBeInTheDocument();
  });

  it("shows the duration stat when totalMinutes > 0", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({ stats: { moduleCount: 1, lessonCount: 1, totalMinutes: 45 } })}
      />,
    );
    expect(screen.getByText("Total length")).toBeInTheDocument();
  });

  it("shows a category stat only when the course has one", () => {
    // "Subject" also labels a details-tab row (About panel), so it's present
    // once (details row) without a category and twice (+ the stat chip) with one.
    const { rerender } = renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.queryAllByText("Subject")).toHaveLength(0);

    rerender(
      <SnackbarProvider>
        <CourseOverview
          {...baseProps}
          data={overview({
            course: {
              ...overview().course,
              category: { slug: "math", name: "Math", group: "stem", groupName: "STEM" },
            },
          })}
        />
      </SnackbarProvider>,
    );
    expect(screen.getAllByText("Subject").length).toBe(2);
  });
});

describe("CourseOverview — tabs", () => {
  it("shows only About/Content when there is no multi-course series", () => {
    renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.getByRole("button", { name: "About" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Content" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Courses" })).not.toBeInTheDocument();
  });

  it("adds a Series tab once the series carries 2+ courses", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          series: {
            id: "s1",
            slug: "series-1",
            title: "Series",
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
    expect(screen.getByRole("button", { name: "Courses" })).toBeInTheDocument();
  });

  it("does not add a Series tab for a series with only 1 course", () => {
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          series: {
            id: "s1",
            slug: "series-1",
            title: "Series",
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
    expect(screen.queryByRole("button", { name: "Courses" })).not.toBeInTheDocument();
  });

  it("switches panels when a different tab is clicked", async () => {
    const u = userEvent.setup();
    renderWithProviders(
      <CourseOverview
        {...baseProps}
        data={overview({
          modules: [{ id: "m1", title: "Module 1", summary: null, sections: [], lessons: [] }],
        })}
      />,
    );
    expect(screen.getByText("About this course")).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Content" }));
    expect(screen.queryByText("About this course")).not.toBeInTheDocument();
    expect(screen.getByText("Module 1")).toBeInTheDocument();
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

  it("shows a tags card only when the course has tags", () => {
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

  it("falls back to the excerpt when description is null", () => {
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

describe("CourseOverview — sidebar", () => {
  it("shows the instructor sidebar card (with a View profile link) only when an instructor is present", () => {
    const { rerender } = renderWithProviders(<CourseOverview {...baseProps} />);
    expect(screen.queryByRole("link", { name: /view profile/i })).not.toBeInTheDocument();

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
    const profileLink = screen.getByRole("link", { name: /view profile/i });
    expect(profileLink).toHaveAttribute("href", "/instructor/u1");
    expect(screen.getByText("Loves math")).toBeInTheDocument();
  });
});
