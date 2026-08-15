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
