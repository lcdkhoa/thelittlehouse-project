import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import MarketingSections, {
  type LandingFeaturedCourse,
  type LandingPlan,
} from "./MarketingSections";

describe("MarketingSections (D-444)", () => {
  const featured: LandingFeaturedCourse[] = [
    {
      slug: "toan-9",
      title: "Toán 9 ôn thi vào 10",
      excerpt: "Khoá học chất lượng",
      coverImage: null,
      categoryName: { vi: "Toán học", en: "Mathematics" },
      enrollCount: 42,
    },
  ];

  const plans: LandingPlan[] = [
    {
      key: "free",
      name: "Gói Cơ bản",
      monthlyAmount: 0,
      badge: "Đủ để mở lớp",
      seatCap: 15,
    },
    {
      key: "premium",
      name: "Gói Nâng Cao",
      monthlyAmount: 109000,
      badge: "Phổ biến",
      seatCap: 200,
    },
  ];

  it("renders teacher marketing sections (weekStrip, featured, plans, closing, footer)", () => {
    renderWithProviders(
      <MarketingSections lane="teacher" viewerRole={null} featured={featured} plans={plans} />,
      { locale: "vi" },
    );

    expect(
      screen.getByRole("heading", { name: "Một tuần dạy học, trong một cuốn sổ." }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Khoá học đang mở" })).toBeInTheDocument();
    expect(screen.getByText("Toán 9 ôn thi vào 10")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Trả tiền theo số ghế, không theo số người xem." }),
    ).toBeInTheDocument();
    expect(screen.getByText("Gói Cơ bản")).toBeInTheDocument();
    expect(screen.getByText("15 ghế")).toBeInTheDocument();
    expect(screen.getByText("Gói Nâng Cao")).toBeInTheDocument();
    expect(screen.getByText("200 ghế")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "So sánh chi tiết các gói" })).toHaveAttribute(
      "href",
      "/pricing",
    );
    expect(
      screen.getByRole("heading", { name: "Mở lớp đầu tiên ngay tối nay." }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Hướng dẫn" })).toHaveAttribute("href", "/help");
    expect(screen.getByRole("link", { name: "Điều khoản" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Bảo mật" })).toHaveAttribute("href", "/privacy");
  });

  it("renders student marketing sections (free promise, no pricing table)", () => {
    renderWithProviders(
      <MarketingSections lane="student" viewerRole={null} featured={featured} plans={plans} />,
      { locale: "vi" },
    );

    expect(screen.getByRole("heading", { name: "Một ngày học của bạn." })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Bạn không phải trả đồng nào." }),
    ).toBeInTheDocument();
    expect(screen.queryByText("So sánh chi tiết các gói")).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Bắt đầu từ bài học đầu tiên." }),
    ).toBeInTheDocument();
  });

  it("resolves primary CTA button according to viewerRole", () => {
    const { rerender } = renderWithProviders(
      <MarketingSections lane="teacher" viewerRole="teacher" featured={[]} plans={[]} />,
      { locale: "vi" },
    );
    expect(screen.getByRole("link", { name: "Vào Bàn giáo viên" })).toHaveAttribute(
      "href",
      "/teach",
    );

    rerender(<MarketingSections lane="teacher" viewerRole="student" featured={[]} plans={[]} />);
    expect(screen.getByRole("link", { name: "Vào Hôm nay" })).toHaveAttribute(
      "href",
      "/my-learning",
    );

    rerender(<MarketingSections lane="teacher" viewerRole="admin" featured={[]} plans={[]} />);
    expect(screen.getByRole("link", { name: "Vào trang quản trị" })).toHaveAttribute(
      "href",
      "/admin",
    );

    rerender(<MarketingSections lane="teacher" viewerRole={null} featured={[]} plans={[]} />);
    expect(screen.getByRole("link", { name: "Mở lớp miễn phí" })).toHaveAttribute(
      "href",
      "/signup",
    );
  });
});
