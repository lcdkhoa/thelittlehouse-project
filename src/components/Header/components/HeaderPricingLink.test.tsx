import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import HeaderPricingLink from "./HeaderPricingLink";

const mockAuth = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth() }));

/**
 * `flags.billing: false` is a live branch with no brand currently setting it —
 * D-378 removed the one white-label customer that did. Until then this case was
 * covered by `<BrandProvider brandId="hoc-vui">`; after the removal `getBrand`
 * falls back to the DEFAULT brand, so that render would have silently become a
 * second copy of the billing=true case and could never fail again.
 *
 * So the flag is overridden at the context seam while everything else (the real
 * brand data, the real provider) stays untouched. `null` = pass through.
 */
const brandStore = vi.hoisted(() => ({ billing: null as boolean | null }));

vi.mock("@/brands/BrandContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/brands/BrandContext")>();
  return {
    ...actual,
    useBrand: () => {
      const brand = actual.useBrand();
      if (brandStore.billing === null) return brand;
      return { ...brand, flags: { ...brand.flags, billing: brandStore.billing } };
    },
  };
});

const { BrandProvider } = await import("@/brands/BrandContext");

beforeEach(() => {
  brandStore.billing = null;
});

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

  it("brand flags.billing=false: KHÔNG render gì cả", () => {
    brandStore.billing = false;
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    const { container } = renderWithProviders(
      <BrandProvider brandId="nha-nho">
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
