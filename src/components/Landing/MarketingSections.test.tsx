import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import MarketingSections, {
  type LandingFeaturedCourse,
  type LandingPlan,
} from "./MarketingSections";

const course = (overrides: Partial<LandingFeaturedCourse> = {}): LandingFeaturedCourse => ({
  slug: "algebra",
  title: "Algebra Basics",
  excerpt: "Learn the basics",
  coverImage: null,
  categoryName: null,
  enrollCount: 42,
  ...overrides,
});

describe("MarketingSections — feature grid", () => {
  it("always renders the 4 feature cards", () => {
    renderWithProviders(<MarketingSections featured={[]} plans={[]} />);
    expect(screen.getByText("Interactive lessons")).toBeInTheDocument();
    expect(screen.getByText("Paths & progress")).toBeInTheDocument();
    expect(screen.getByText("Verifiable certificates")).toBeInTheDocument();
    expect(screen.getByText("Vietnamese – English")).toBeInTheDocument();
  });

  it("always renders the final CTA and footer", () => {
    renderWithProviders(<MarketingSections featured={[]} plans={[]} />);
    expect(screen.getByRole("link", { name: /start for free/i })).toHaveAttribute(
      "href",
      "/signup",
    );
    expect(screen.getByText(/Ngôi Nhà Nhỏ/)).toBeInTheDocument();
  });
});

describe("MarketingSections — featured courses", () => {
  it("hides the featured section entirely when there are no featured courses", () => {
    renderWithProviders(<MarketingSections featured={[]} plans={[]} />);
    expect(screen.queryByText("Featured courses")).not.toBeInTheDocument();
  });

  it("shows featured course cards with a category label and enrollment count", () => {
    renderWithProviders(
      <MarketingSections
        featured={[course({ categoryName: "Math", enrollCount: 100 })]}
        plans={[]}
      />,
    );
    expect(screen.getByText("Featured courses")).toBeInTheDocument();
    expect(screen.getByText("Algebra Basics")).toBeInTheDocument();
    expect(screen.getByText("Math")).toBeInTheDocument();
    expect(screen.getByText("100 learners")).toBeInTheDocument();
    const link = screen.getByText("Algebra Basics").closest("a");
    expect(link).toHaveAttribute("href", "/courses/algebra");
  });

  it("omits the category label when categoryName is null", () => {
    renderWithProviders(
      <MarketingSections featured={[course({ categoryName: null })]} plans={[]} />,
    );
    expect(screen.getByText("Algebra Basics")).toBeInTheDocument();
  });

  it("shows a 'view all courses' link when there are featured courses", () => {
    renderWithProviders(<MarketingSections featured={[course()]} plans={[]} />);
    expect(screen.getByRole("link", { name: /browse all courses/i })).toHaveAttribute(
      "href",
      "/courses",
    );
  });
});

describe("MarketingSections — pricing teaser", () => {
  const plan = (overrides: Partial<LandingPlan> = {}): LandingPlan => ({
    key: "premium",
    name: "Premium",
    monthlyAmount: 99000,
    ...overrides,
  });

  it("hides the pricing section entirely when there are no plans", () => {
    renderWithProviders(<MarketingSections featured={[]} plans={[]} />);
    expect(screen.queryByText("Pick the plan that fits")).not.toBeInTheDocument();
  });

  it("shows a formatted monthly price for a paid plan", () => {
    renderWithProviders(<MarketingSections featured={[]} plans={[plan()]} />);
    expect(screen.getByText("Pick the plan that fits")).toBeInTheDocument();
    expect(screen.getByText("99,000 ₫")).toBeInTheDocument();
    expect(screen.getByText("/month")).toBeInTheDocument();
  });

  it("shows 'Free' with no /month caption for a free plan", () => {
    renderWithProviders(
      <MarketingSections featured={[]} plans={[plan({ key: "free", monthlyAmount: 0 })]} />,
    );
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.queryByText("/month")).not.toBeInTheDocument();
  });

  it("treats a null monthlyAmount as free too", () => {
    renderWithProviders(
      <MarketingSections featured={[]} plans={[plan({ monthlyAmount: null })]} />,
    );
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  it("badges the ultra plan as the top tier", () => {
    renderWithProviders(
      <MarketingSections featured={[]} plans={[plan({ key: "ultra", name: "Ultra" })]} />,
    );
    expect(screen.getByText("ULTRA")).toBeInTheDocument();
  });

  it("does not badge a non-ultra plan", () => {
    renderWithProviders(<MarketingSections featured={[]} plans={[plan({ key: "premium" })]} />);
    expect(screen.queryByText("ULTRA")).not.toBeInTheDocument();
  });

  it("shows a compare-plans link when there are plans", () => {
    renderWithProviders(<MarketingSections featured={[]} plans={[plan()]} />);
    expect(screen.getByRole("link", { name: /compare plans in detail/i })).toHaveAttribute(
      "href",
      "/pricing",
    );
  });
});
