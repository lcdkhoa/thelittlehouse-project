import { describe, expect, it } from "vitest";
import { BrandProvider } from "@/brands/BrandContext";
import { renderWithProviders, screen } from "../../../../test/render";
import HeaderPricingLink from "./HeaderPricingLink";

describe("HeaderPricingLink", () => {
  it("brand mặc định (Nhà Nhỏ, flags.billing=true): hiện link tới /pricing", () => {
    renderWithProviders(
      <BrandProvider brandId="nha-nho">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "vi" },
    );
    expect(screen.getByRole("link", { name: "Bảng giá" })).toHaveAttribute("href", "/pricing");
  });

  it("brand flags.billing=false (Học Vui): KHÔNG render gì cả", () => {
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
    renderWithProviders(
      <BrandProvider brandId="nha-nho">
        <HeaderPricingLink />
      </BrandProvider>,
      { locale: "en" },
    );
    expect(screen.getByRole("link", { name: "Pricing" })).toBeInTheDocument();
  });
});
