import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import InstructorProfileClient from "./InstructorProfileClient";

/** Public instructor profile (D-147): header + course grid, no email shown. */

type Props = Parameters<typeof InstructorProfileClient>[0];

function profileFixture(over: Partial<Props["profile"]> = {}): Props["profile"] {
  return {
    id: "u1",
    name: "Ann Teacher",
    image: null,
    bio: "Loves algebra",
    courses: [
      {
        id: "c1",
        slug: "algebra",
        title: "Algebra",
        excerpt: "Intro",
        coverImage: "https://cdn/c.jpg",
        coverPosition: null,
        level: "BEGINNER",
        accentKey: null,
      },
      {
        id: "c2",
        slug: "geometry",
        title: "Geometry",
        excerpt: "Shapes",
        coverImage: null,
        coverPosition: null,
        level: "MOI_CAP",
        accentKey: null,
      },
    ],
    ...over,
  };
}

const render = (over: Partial<Props["profile"]> = {}) =>
  renderWithProviders(<InstructorProfileClient profile={profileFixture(over)} />, { locale: "en" });

describe("InstructorProfileClient", () => {
  it("renders the instructor header and bio", () => {
    render();
    expect(screen.getByRole("heading", { name: "Ann Teacher" })).toBeInTheDocument();
    expect(screen.getByText("Loves algebra")).toBeInTheDocument();
  });

  it("links each course to its overview page", () => {
    render();
    expect(screen.getByRole("link", { name: /algebra/i })).toHaveAttribute(
      "href",
      "/courses/algebra",
    );
    expect(screen.getByRole("link", { name: /geometry/i })).toHaveAttribute(
      "href",
      "/courses/geometry",
    );
  });

  it("omits the bio block when there is none", () => {
    render({ bio: null });
    expect(screen.queryByText("Loves algebra")).toBeNull();
    expect(screen.getByRole("heading", { name: "Ann Teacher" })).toBeInTheDocument();
  });

  it("shows the empty state when the instructor has no courses", () => {
    render({ courses: [] });
    expect(screen.getByText("This instructor has no public courses yet.")).toBeInTheDocument();
  });
});

describe("InstructorProfileClient — ảnh bìa không tin được (D-460 H2)", () => {
  it("quotes a hostile cover URL so it cannot inject declarations", () => {
    const { container } = render({
      courses: [
        {
          id: "c1",
          slug: "algebra",
          title: "Algebra",
          excerpt: "Intro",
          coverImage: "https://x.test/a.png);position:fixed;inset:0",
          coverPosition: null,
          level: "BEGINNER",
          accentKey: null,
        },
      ],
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
      courses: [
        {
          id: "c1",
          slug: "algebra",
          title: "Algebra",
          excerpt: "Intro",
          coverImage: "javascript:alert(1)",
          coverPosition: null,
          level: "BEGINNER",
          accentKey: null,
        },
      ],
    });
    const hasJavascript = Array.from(container.querySelectorAll<HTMLElement>("*")).some((el) =>
      getComputedStyle(el).backgroundImage.includes("javascript"),
    );
    expect(hasJavascript).toBe(false);
  });

  it("không thoát khỏi rule khi coverPosition chứa ngoặc nhọn", () => {
    const { container } = render({
      courses: [
        {
          id: "c1",
          slug: "algebra",
          title: "Algebra",
          excerpt: "Intro",
          coverImage: "https://x.test/a.png",
          coverPosition: "center}body{display:none",
          level: "BEGINNER",
          accentKey: null,
        },
      ],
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
      courses: [
        {
          id: "c1",
          slug: "algebra",
          title: "Algebra",
          excerpt: "Intro",
          coverImage: "https://x.test/a.png",
          coverPosition: "48% 7%",
          level: "BEGINNER",
          accentKey: null,
        },
      ],
    });
    const cover = Array.from(container.querySelectorAll<HTMLElement>("*")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );
    expect(cover).toBeDefined();
    expect(getComputedStyle(cover!).backgroundPosition).toBe("48% 7%");
  });
});
