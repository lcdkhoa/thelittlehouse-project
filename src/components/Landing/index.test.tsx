import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import type { HeroRailData } from "./HeroChapterRail";
import Landing from "./index";

/**
 * Landing của khách chưa đăng nhập (D-354 pha 5): hero mở bằng rãnh chương của
 * một khoá học có thật, ba con số đếm được, mascot ở dải giới thiệu bên dưới.
 */

vi.mock("./MarketingSections", () => ({ default: () => <div data-testid="marketing" /> }));
vi.mock("./MascotVideo", () => ({ default: () => <div data-testid="mascot" /> }));
vi.mock("./WeatherScene", () => ({ default: () => <div data-testid="weather" /> }));
vi.mock("@/components/Header/components/UtilityControls", () => ({
  default: () => <div data-testid="utility" />,
}));

const rail: HeroRailData = {
  courseSlug: "hoa-hoc-10",
  courseTitle: "Hoá học 10",
  moduleTitle: "Bảng tuần hoàn",
  moduleIndex: 3,
  lessonCount: 7,
  lessons: [{ id: "l1", title: "Cấu tạo nguyên tử", type: "VIDEO", durationMinutes: 8 }],
};

const stats = { subjectCount: 31, levelCount: 6, freeStudentCap: 15 };

describe("Landing", () => {
  it("leads with what the product does, in both locales", () => {
    renderWithProviders(<Landing />, { locale: "en" });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/your class/i);

    renderWithProviders(<Landing />, { locale: "vi" });
    expect(screen.getAllByRole("heading", { level: 1 })[1].textContent).toMatch(/Lớp của thầy cô/);
  });

  it("offers both CTAs and points them at pages a signed-out visitor can open", () => {
    renderWithProviders(<Landing />, { locale: "vi" });
    expect(screen.getByRole("link", { name: /Mở lớp miễn phí/i })).toHaveAttribute(
      "href",
      "/signup",
    );
    expect(screen.getByRole("link", { name: /Xem thư viện khoá học/i })).toHaveAttribute(
      "href",
      "/courses",
    );
  });

  it("shows the numbers it was given, not numbers baked into the markup", () => {
    // Đây là điểm của cả spec §4: ba con số phải đếm được. Nếu component in ra
    // "20/6/15" bất kể props thì việc đếm ở server là vô nghĩa.
    renderWithProviders(<Landing stats={stats} />, { locale: "vi" });
    expect(screen.getByText("31")).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.queryByText("20")).not.toBeInTheDocument();
  });

  it("opens the hero with the real chapter rail when the catalog has one", () => {
    renderWithProviders(<Landing heroRail={rail} />, { locale: "vi" });
    expect(screen.getByText(/Chương 3 · Bảng tuần hoàn/)).toBeInTheDocument();
    expect(screen.getByText("Cấu tạo nguyên tử")).toBeInTheDocument();
  });

  it("still renders a complete hero when there is no course to show", () => {
    // DB mới, chưa có khoá công khai nào: hero phải đứng được bằng chữ + số.
    renderWithProviders(<Landing heroRail={null} />, { locale: "vi" });
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/Chương/)).not.toBeInTheDocument();
  });

  it("keeps the mascot on the page but out of the hero (spec §4)", () => {
    renderWithProviders(<Landing />, { locale: "vi" });
    const mascot = screen.getByTestId("mascot");
    expect(mascot).toBeInTheDocument();
    // Mascot không được nằm trong <main> (hero) nữa — đó là lý do hero được
    // dựng lại: chỗ đó dành cho buổi học, không dành cho ảnh minh hoạ.
    expect(screen.getByRole("main").contains(mascot)).toBe(false);
  });

  it("keeps the sky backdrop and the marketing sections", () => {
    renderWithProviders(<Landing />, { locale: "en" });
    expect(screen.getByTestId("weather")).toBeInTheDocument();
    expect(screen.getByTestId("marketing")).toBeInTheDocument();
  });

  it("no longer greets by time of day", () => {
    renderWithProviders(<Landing />, { locale: "vi" });
    expect(screen.queryByText(/Chào buổi/)).not.toBeInTheDocument();
  });
});
