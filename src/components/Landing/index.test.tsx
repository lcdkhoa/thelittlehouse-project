import { describe, expect, it, vi } from "vitest";
import { screen, userEvent } from "../../../test/render";
import { renderWithProviders } from "../../../test/render";
import type { HeroRailData } from "./HeroChapterRail";
import Landing from "./index";

/**
 * Landing của khách chưa đăng nhập. Hero mở bằng bằng chứng có thật (D-354 pha
 * 5) và từ D-387 có HAI LÀN: giáo viên (mặc định, người trả tiền) và học sinh.
 * Công tắc phải đổi HẲN nội dung, không chỉ đổi vài chữ.
 */

vi.mock("./MarketingSections", () => ({ default: () => <div data-testid="marketing" /> }));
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

const student = () => screen.getByRole("button", { name: "Tôi là học sinh" });

describe("Landing — the teacher lane (default)", () => {
  it("opens on the teacher door, because the teacher is the one who pays", () => {
    renderWithProviders(<Landing />, { locale: "vi" });
    expect(screen.getByRole("button", { name: "Tôi là giáo viên" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Lớp của thầy cô/);
  });

  it("leads with what the product does, in both locales", () => {
    renderWithProviders(<Landing />, { locale: "en" });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/your class/i);
  });

  it("points both CTAs at pages a signed-out visitor can open", () => {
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
    expect(screen.queryByText("20")).not.toBeInTheDocument();
  });

  it("shows the gradebook, not the chapter rail", () => {
    renderWithProviders(<Landing heroRail={rail} />, { locale: "vi" });
    expect(screen.getByText(/Bài tập 3/)).toBeInTheDocument();
    expect(screen.queryByText(/Chương 3 · Bảng tuần hoàn/)).not.toBeInTheDocument();
  });
});

describe("Landing — the student lane", () => {
  it("swaps the headline, the eyebrow and the numbers when the visitor changes door", async () => {
    renderWithProviders(<Landing stats={stats} />, { locale: "vi" });
    await userEvent.click(student());

    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Lớp của bạn ở đây/);
    expect(screen.getByText(/Dành cho người đang đi học/i)).toBeInTheDocument();
    expect(screen.getByText("0đ")).toBeInTheDocument();
    // Con số của giáo viên phải BIẾN MẤT — nếu còn thì công tắc chỉ đổi chữ.
    expect(screen.queryByText("31")).not.toBeInTheDocument();
  });

  it("sends the student to the catalog first, not to signup", async () => {
    renderWithProviders(<Landing />, { locale: "vi" });
    await userEvent.click(student());
    expect(screen.getByRole("link", { name: /Tìm khoá học/i })).toHaveAttribute("href", "/courses");
    expect(screen.getByRole("link", { name: /Tạo tài khoản miễn phí/i })).toHaveAttribute(
      "href",
      "/signup",
    );
  });

  it("opens the hero with the real chapter rail when the catalog has one", async () => {
    renderWithProviders(<Landing heroRail={rail} />, { locale: "vi" });
    await userEvent.click(student());
    expect(screen.getByText(/Chương 3 · Bảng tuần hoàn/)).toBeInTheDocument();
    expect(screen.getByText("Cấu tạo nguyên tử")).toBeInTheDocument();
    expect(screen.queryByText(/Bài tập 3/)).not.toBeInTheDocument();
  });

  it("still renders a complete hero when there is no course to show", async () => {
    // DB mới, chưa có khoá công khai nào: hero phải đứng được bằng chữ + số.
    renderWithProviders(<Landing heroRail={null} />, { locale: "vi" });
    await userEvent.click(student());
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByText(/Chương/)).not.toBeInTheDocument();
  });

  it("goes back to the teacher lane when the visitor changes their mind", async () => {
    renderWithProviders(<Landing stats={stats} />, { locale: "vi" });
    await userEvent.click(student());
    await userEvent.click(screen.getByRole("button", { name: "Tôi là giáo viên" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/Lớp của thầy cô/);
    expect(screen.getByText("31")).toBeInTheDocument();
  });
});

describe("Landing — the page around the hero", () => {
  it("keeps the marketing sections", () => {
    renderWithProviders(<Landing />, { locale: "en" });
    expect(screen.getByTestId("marketing")).toBeInTheDocument();
  });

  it("no longer opens with the sky backdrop — the hero opens with the product", () => {
    renderWithProviders(<Landing />, { locale: "vi" });
    expect(screen.queryByTestId("weather-scene")).not.toBeInTheDocument();
  });

  it("no longer greets by time of day", () => {
    renderWithProviders(<Landing />, { locale: "vi" });
    expect(screen.queryByText(/Chào buổi/)).not.toBeInTheDocument();
  });
});
