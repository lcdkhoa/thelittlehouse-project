import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";
import type { BrandConfig } from "@/brands/types";
import { nhaNho } from "@/brands/nha-nho";
import { LANDING_COPY } from "./content";
import LandingFooter from "./LandingFooter";

/** Chân trang landing (D-388). */

let brand: BrandConfig = nhaNho;
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => brand }));

function render(overrides: Partial<BrandConfig> = {}, locale: "vi" | "en" = "vi") {
  brand = { ...nhaNho, ...overrides };
  return renderWithProviders(<LandingFooter lane="teacher" />, { locale });
}

describe("LandingFooter — links", () => {
  it("points every link at a route that exists", () => {
    render();
    const expected: Record<string, string> = {
      "Thư viện khoá học": "/courses",
      "Bảng giá": "/pricing",
      "Mở lớp miễn phí": "/signup",
      "Tra cứu chứng chỉ": "/verify",
      "Trung tâm hướng dẫn": "/help",
      "Bắt đầu — thầy cô": "/help/getStarted",
      "Bắt đầu — học sinh": "/help/studentGetStarted",
      "Đăng nhập": "/login",
      "Tạo tài khoản": "/signup",
      "Gói của tôi": "/account/subscription",
    };
    for (const [label, href] of Object.entries(expected)) {
      expect(screen.getByRole("link", { name: label }), label).toHaveAttribute("href", href);
    }
  });

  it("always offers the terms and the privacy policy", () => {
    render();
    expect(screen.getByRole("link", { name: "Điều khoản dịch vụ" })).toHaveAttribute(
      "href",
      "/terms",
    );
    expect(screen.getByRole("link", { name: "Chính sách bảo mật" })).toHaveAttribute(
      "href",
      "/privacy",
    );
  });

  it("uses the same routes whichever language the reader picked", () => {
    // Đường dẫn viết một lần trong component; nếu ai đó nhân đôi nó sang bảng
    // copy thì hai bản dịch sẽ lệch và test này bắt được.
    render({}, "en");
    expect(screen.getByRole("link", { name: "Course library" })).toHaveAttribute(
      "href",
      "/courses",
    );
    expect(screen.getByRole("link", { name: "Check a certificate" })).toHaveAttribute(
      "href",
      "/verify",
    );
  });
});

describe("LandingFooter — contact", () => {
  it("shows the brand's support address as a mail link", () => {
    render({ support: { email: "support@ngoinhanho.com.vn" } });
    expect(screen.getByRole("link", { name: "support@ngoinhanho.com.vn" })).toHaveAttribute(
      "href",
      "mailto:support@ngoinhanho.com.vn",
    );
  });

  it("prints no contact block at all when the brand has no address", () => {
    // Một brand white-label khác chưa khai email — thà im lặng còn hơn in nhãn
    // "Liên hệ:" rồi bỏ trống.
    render({ support: undefined });
    expect(screen.queryByText(/Liên hệ:/)).not.toBeInTheDocument();
  });
});

describe("LandingFooter — social channels", () => {
  it("renders the channels as placeholders while the brand has no URLs", () => {
    // Owner chốt 2026-08-15: dựng sẵn chỗ, kênh xây sau. Chỗ giữ chỗ KHÔNG được
    // là link chết.
    render({ social: undefined });
    expect(screen.getByTitle(/Facebook — Sắp có/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Facebook" })).not.toBeInTheDocument();
  });

  it("turns a channel into a real link as soon as the brand gets a URL", () => {
    render({ social: { facebook: "https://facebook.com/ngoinhanho" } });
    const link = screen.getByRole("link", { name: "Facebook" });
    expect(link).toHaveAttribute("href", "https://facebook.com/ngoinhanho");
    expect(link).toHaveAttribute("rel", "noopener");
  });

  it("leaves the other channels as placeholders when only one is live", () => {
    render({ social: { facebook: "https://facebook.com/ngoinhanho" } });
    expect(screen.getByTitle(/Zalo — Sắp có/)).toBeInTheDocument();
    expect(screen.getByTitle(/YouTube — Sắp có/)).toBeInTheDocument();
  });
});

describe("LandingFooter — structure", () => {
  it("renders one heading per column of the copy table", () => {
    render();
    for (const column of LANDING_COPY.vi.shared.footerColumns) {
      expect(screen.getByRole("heading", { name: column.heading })).toBeInTheDocument();
    }
  });

  it("carries the brand name, not a hardcoded one", () => {
    render({ siteName: "Trường Của Tôi" });
    expect(screen.getAllByText("Trường Của Tôi").length).toBeGreaterThan(0);
  });
});
