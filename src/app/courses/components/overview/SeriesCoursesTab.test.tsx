import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import SeriesCoursesTab from "./SeriesCoursesTab";

/** The "Khóa học" series tab (D-147): siblings in seriesOrder; current highlighted. */

type Props = Parameters<typeof SeriesCoursesTab>[0];

function seriesFixture(overrides: Record<string, unknown> = {}): Props["series"] {
  return {
    title: "Math track",
    excerpt: "A three-course series",
    courses: [
      {
        id: "c1",
        slug: "algebra",
        title: "Algebra",
        excerpt: "Intro to algebra",
        coverImage: "https://cdn/cover.jpg",
        coverPosition: "top",
        level: "BEGINNER",
      },
      {
        id: "c2",
        slug: "geometry",
        title: "Geometry",
        excerpt: "Shapes",
        coverImage: null,
        coverPosition: null,
        level: "MOI_CAP",
      },
    ],
    ...overrides,
  } as unknown as Props["series"];
}

function render(props: Partial<Props> = {}) {
  return renderWithProviders(
    <SeriesCoursesTab
      series={seriesFixture()}
      currentCourseId="c1"
      levelLabel={(l) => `Level:${l}`}
      {...props}
    />,
    { locale: "en" },
  );
}

describe("SeriesCoursesTab", () => {
  it("highlights the current course (no link) and links the others", () => {
    render();
    // The current course (c1) is not a link; the sibling (c2) is.
    const geometryLink = screen.getByRole("link", { name: /geometry/i });
    expect(geometryLink).toHaveAttribute("href", "/courses/geometry");
    expect(screen.queryByRole("link", { name: /algebra/i })).toBeNull();
    // "Viewing" chip marks the current course.
    expect(screen.getByText("Viewing")).toBeInTheDocument();
  });

  it("shows the level chip only for a real level (not MOI_CAP)", () => {
    render();
    expect(screen.getByText("Level:BEGINNER")).toBeInTheDocument();
    expect(screen.queryByText("Level:MOI_CAP")).toBeNull();
  });

  it("renders the series title and excerpt", () => {
    render();
    expect(screen.getByText("Math track")).toBeInTheDocument();
    expect(screen.getByText("A three-course series")).toBeInTheDocument();
  });

  it("tolerates a series with no excerpt", () => {
    render({ series: seriesFixture({ excerpt: null }) });
    expect(screen.getByText("Math track")).toBeInTheDocument();
  });
});

describe("SeriesCoursesTab — ảnh bìa không tin được (D-460 H2)", () => {
  it("quotes a hostile cover URL so it cannot inject declarations", () => {
    const { container } = render({
      series: seriesFixture({
        courses: [
          {
            id: "c1",
            slug: "algebra",
            title: "Algebra",
            excerpt: "Intro",
            coverImage: "https://x.test/a.png);position:fixed;inset:0",
            coverPosition: "top",
            level: "BEGINNER",
          },
        ],
      }),
    });
    const cover = Array.from(container.querySelectorAll<HTMLElement>("*")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );
    expect(cover).toBeDefined();
    expect(getComputedStyle(cover!).position).not.toBe("fixed");
    expect(getComputedStyle(cover!).backgroundImage).toContain(
      'url("https://x.test/a.png);position:fixed;inset:0")',
    );
  });

  it("rejects a javascript: cover URL", () => {
    const { container } = render({
      series: seriesFixture({
        courses: [
          {
            id: "c1",
            slug: "algebra",
            title: "Algebra",
            excerpt: "Intro",
            coverImage: "javascript:alert(1)",
            coverPosition: null,
            level: "BEGINNER",
          },
        ],
      }),
    });
    const hasJavascript = Array.from(container.querySelectorAll<HTMLElement>("*")).some((el) =>
      getComputedStyle(el).backgroundImage.includes("javascript"),
    );
    expect(hasJavascript).toBe(false);
  });

  it("không thoát khỏi rule khi coverPosition chứa ngoặc nhọn", () => {
    const { container } = render({
      series: seriesFixture({
        courses: [
          {
            id: "c1",
            slug: "algebra",
            title: "Algebra",
            excerpt: "Intro",
            coverImage: "https://x.test/a.png",
            coverPosition: "center}body{display:none",
            level: "BEGINNER",
          },
        ],
      }),
    });
    const cover = Array.from(container.querySelectorAll<HTMLElement>("*")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );
    expect(cover).toBeDefined();
    expect(getComputedStyle(document.body).display).not.toBe("none");
    expect(getComputedStyle(cover!).backgroundPosition).not.toContain("body");
  });

  it("giữ nguyên background-position hợp lệ", () => {
    const { container } = render({
      series: seriesFixture({
        courses: [
          {
            id: "c1",
            slug: "algebra",
            title: "Algebra",
            excerpt: "Intro",
            coverImage: "https://x.test/a.png",
            coverPosition: "48% 7%",
            level: "BEGINNER",
          },
        ],
      }),
    });
    const cover = Array.from(container.querySelectorAll<HTMLElement>("*")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );
    expect(cover).toBeDefined();
    expect(getComputedStyle(cover!).backgroundPosition).toBe("48% 7%");
  });
});
