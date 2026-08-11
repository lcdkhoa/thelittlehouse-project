import { describe, expect, it, vi } from "vitest";
import { BrandProvider } from "@/brands/BrandContext";
import { renderWithProviders, screen } from "../../../../test/render";
import HeaderPricingLink from "./HeaderPricingLink";

const mockAuth = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth() }));

describe("HeaderPricingLink", () => {
  it("brand mặc định (Nhà Nhỏ, flags.billing=true): hiện link tới /pricing", () => {
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    renderWithProviders(
      <BrandProvider brandId="nha-nho">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "vi" },
    );
    expect(screen.getByRole("link", { name: "Bảng giá" })).toHaveAttribute("href", "/pricing");
  });

  it("brand flags.billing=false (Học Vui): KHÔNG render gì cả", () => {
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    const { container } = renderWithProviders(
      <BrandProvider brandId="hoc-vui">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "vi" },
    );
    expect(screen.queryByRole("link", { name: "Bảng giá" })).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it("nhãn theo locale en", () => {
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    renderWithProviders(
      <BrandProvider brandId="nha-nho">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "en" },
    );
    expect(screen.getByRole("link", { name: "Pricing" })).toBeInTheDocument();
  });

  it("student role + billing=true: KHÔNG render (pricing là concept teacher-only)", () => {
    mockAuth.mockReturnValue({ user: { role: "student" } });
    const { container } = renderWithProviders(
      <BrandProvider brandId="nha-nho">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "vi" },
    );
    expect(screen.queryByRole("link", { name: "Bảng giá" })).not.toBeInTheDocument();
    expect(container).toBeEmptyDOMElement();
  });

  it("anonymous user (chưa đăng nhập): vẫn hiện pricing", () => {
    mockAuth.mockReturnValue({ user: null });
    renderWithProviders(
      <BrandProvider brandId="nha-nho">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "vi" },
    );
    expect(screen.getByRole("link", { name: "Bảng giá" })).toHaveAttribute("href", "/pricing");
  });
});

