import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { renderWithProviders } from "../../../test/render";
import Header from "./index";

/** The transparent overlay header: visibility rules, login-page trimming. */

vi.mock("@/brands/BrandContext", () => ({
  useBrand: () => ({
    siteName: "Nhà Nhỏ",
    assets: { logo: "/logo.png", favicon: "/icon.ico" },
  }),
}));
vi.mock("./components/HeaderClockWidget", () => ({ default: () => <div data-testid="clock" /> }));
vi.mock("./components/HeaderMyLearningLink", () => ({
  default: () => <div data-testid="my-learning" />,
}));
vi.mock("./components/HeaderSearchBar", () => ({ default: () => <div data-testid="search" /> }));
vi.mock("./components/UtilityControls", () => ({ default: () => <div data-testid="utility" /> }));

const setPath = (p: string) => vi.mocked(usePathname).mockReturnValue(p);

beforeEach(() => setPath("/teach"));
afterEach(() => vi.clearAllMocks());

describe("Header visibility", () => {
  it("renders nothing on the landing route", () => {
    setPath("/");
    const { container } = renderWithProviders(<Header />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing inside the course player", () => {
    setPath("/courses/algebra/learn");
    const { container } = renderWithProviders(<Header />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the full header on a normal route", () => {
    renderWithProviders(<Header />, { locale: "en" });
    expect(screen.getByRole("img", { name: "Nhà Nhỏ" })).toBeInTheDocument();
    expect(screen.getByTestId("my-learning")).toBeInTheDocument();
    expect(screen.getByTestId("search")).toBeInTheDocument();
    expect(screen.getByTestId("utility")).toBeInTheDocument();
  });

  it("trims the my-learning link and search on the login page", () => {
    setPath("/login");
    renderWithProviders(<Header />, { locale: "en" });
    expect(screen.queryByTestId("my-learning")).toBeNull();
    expect(screen.queryByTestId("search")).toBeNull();
    // The utility cluster still renders (account control is toggled off internally).
    expect(screen.getByTestId("utility")).toBeInTheDocument();
  });

  it("responds to scroll without crashing (glassy chrome toggle)", () => {
    renderWithProviders(<Header />, { locale: "en" });
    fireEvent.scroll(window, { target: { scrollY: 50 } });
    expect(screen.getByTestId("utility")).toBeInTheDocument();
  });
});
