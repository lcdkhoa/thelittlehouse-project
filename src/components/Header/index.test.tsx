import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { usePathname } from "next/navigation";
import { renderWithProviders } from "../../../test/render";
import type { NavCategoryGroup } from "@/lib/nav-categories";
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

const NAV: NavCategoryGroup[] = [
  {
    group: "khtn-cong-nghe",
    groupName: { en: "Natural Sciences", vi: "Khoa học tự nhiên" },
    items: [{ slug: "toan", name: { en: "Mathematics", vi: "Toán học" } }],
  },
];

const setPath = (p: string) => vi.mocked(usePathname).mockReturnValue(p);

beforeEach(() => setPath("/teach"));
afterEach(() => vi.clearAllMocks());

describe("Header visibility", () => {
  it("renders nothing on the landing route", () => {
    setPath("/");
    const { container } = renderWithProviders(<Header navCategories={NAV} />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing inside the course player", () => {
    setPath("/courses/algebra/learn");
    const { container } = renderWithProviders(<Header navCategories={NAV} />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the full header on a normal route", () => {
    renderWithProviders(<Header navCategories={NAV} />, { locale: "en" });
    expect(screen.getByRole("img", { name: "Nhà Nhỏ" })).toBeInTheDocument();
    expect(screen.getByTestId("my-learning")).toBeInTheDocument();
    expect(screen.getByTestId("search")).toBeInTheDocument();
    expect(screen.getByTestId("utility")).toBeInTheDocument();
  });

  it("renders nothing on the auth routes — AuthShell carries its own chrome", () => {
    // Before the split-panel redesign the header stayed on /login with its
    // my-learning link and search trimmed away; now the whole bar is gone, and
    // the shell re-offers the logo + language toggle itself.
    setPath("/login");
    const { container } = renderWithProviders(<Header navCategories={NAV} />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing on a nested auth route (/onboarding/role)", () => {
    setPath("/onboarding/role");
    const { container } = renderWithProviders(<Header navCategories={NAV} />, { locale: "en" });
    expect(container).toBeEmptyDOMElement();
  });

  it("responds to scroll without crashing (glassy chrome toggle)", () => {
    renderWithProviders(<Header navCategories={NAV} />, { locale: "en" });
    fireEvent.scroll(window, { target: { scrollY: 50 } });
    expect(screen.getByTestId("utility")).toBeInTheDocument();
  });

  it("không còn hiển thị đồng hồ trong global header (owner gỡ 2026-08-09)", () => {
    renderWithProviders(<Header navCategories={NAV} />, { locale: "en" });
    expect(screen.queryByTestId("clock")).not.toBeInTheDocument();
  });
});
