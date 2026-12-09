import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { usePathname } from "next/navigation";
import { renderWithProviders } from "../../../test/render";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import Header from "./index";

/** The transparent overlay header: visibility rules, login-page trimming. */

// Mock PHẲNG (không `importActual` — bẫy đã biết: nó phá mock toàn cục ở
// test/setup.ts). Mock này che TOÀN BỘ module, nên `flags` bắt buộc phải có,
// nếu không `HeaderPricingLink` nổ khi đọc `brand.flags.billing`.
// Bộ icon theo môn (D-362): HeaderExploreMenu đọc `useFeature`. Header test
// không dựng EntitlementProvider nên mock phẳng, mặc định KHÔNG có quyền.
vi.mock("@/contexts/EntitlementContext", () => ({
  useFeature: () => ({ allowed: false, requiredPlan: null }),
}));

vi.mock("@/brands/BrandContext", () => ({
  useBrand: () => ({
    siteName: "Nhà Nhỏ",
    assets: { logo: "/logo.png", favicon: "/icon.ico" },
    flags: { billing: true, socialLogin: true },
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
    items: [{ slug: "toan", name: { en: "Mathematics", vi: "Toán học" }, icon: null }],
  },
];

const setPath = (p: string) => vi.mocked(usePathname).mockReturnValue(p);

beforeEach(() => setPath("/courses"));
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

describe("Header navigation", () => {
  it("mega-menu dựng từ navCategories được truyền vào", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Header navCategories={NAV} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    expect(screen.getByRole("link", { name: "Toán học" })).toHaveAttribute(
      "href",
      "/courses/category/toan",
    );
  });

  it("có cả lối vào desktop và lối vào mobile, tên khả truy cập khác nhau", () => {
    // jsdom 31 đánh giá @media (min-width: 900px) theo 1024px nên nút mobile có
    // display:none; dùng hidden: true để xác nhận cả hai lối vào đều có trong DOM
    // với tên khả truy cập khác nhau ("Khám phá" vs "Mở menu").
    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    renderWithProviders(<Header navCategories={NAV} />, { locale: "vi" });
    expect(screen.getByRole("button", { name: "Khám phá" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mở menu", hidden: true })).toBeInTheDocument();
  });

  it("navCategories rỗng vẫn mở được menu và hiện trạng thái trống", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Header navCategories={[]} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Khám phá" }));
    expect(screen.getByText("Chưa có môn học nào để khám phá.")).toBeInTheDocument();
  });

  /**
   * "Khám phá" là mục DUY NHẤT luôn có mặt: `HeaderMyLearningLink` trả null cho
   * giáo viên và cả trong lúc session đang tải, nên để nó đứng đầu thì mục đầu
   * tiên của nav nhảy chỗ mỗi lần tải nguội. Đưa Khám phá lên trước vừa khớp
   * drawer mobile (vốn đã Khám phá trước), vừa làm nav đứng yên.
   */
  it("Khám phá đứng TRƯỚC Góc học tập trên thanh điều hướng", () => {
    renderWithProviders(<Header navCategories={NAV} />, { locale: "vi" });
    const explore = screen.getByRole("button", { name: "Khám phá" });
    const myLearning = screen.getByTestId("my-learning");
    // DOCUMENT_POSITION_FOLLOWING = 4: `myLearning` đứng SAU `explore` trong DOM.
    expect(explore.compareDocumentPosition(myLearning) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});
