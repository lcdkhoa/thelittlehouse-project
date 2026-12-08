import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent, waitFor, within } from "../../../../test/render";
import type { NavCategoryGroup } from "@/lib/nav-categories";
import HeaderMobileNav from "./HeaderMobileNav";

const mockBrand = vi.fn();
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => mockBrand() }));

const mockAuth = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth() }));

const GROUPS: NavCategoryGroup[] = [
  {
    group: "khtn-cong-nghe",
    groupName: { en: "Natural Sciences", vi: "Khoa học tự nhiên" },
    items: [{ slug: "toan", name: { en: "Mathematics", vi: "Toán học" } }],
  },
];

describe("HeaderMobileNav", () => {
  it("đóng mặc định: không có nội dung drawer trong DOM", () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "vi" });
    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    expect(screen.getByRole("button", { name: "Mở menu", hidden: true })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Toán học" })).not.toBeInTheDocument();
  });

  it("mở drawer: có môn, có cấp học, có Bảng giá", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Mở menu", hidden: true }));

    const drawer = screen.getByRole("presentation");
    expect(within(drawer).getByRole("link", { name: "Toán học" })).toHaveAttribute(
      "href",
      "/courses/category/toan",
    );
    expect(within(drawer).getByRole("link", { name: "Tiểu học" })).toHaveAttribute(
      "href",
      "/courses/level/tieu-hoc",
    );
    expect(within(drawer).getByRole("link", { name: "Bảng giá" })).toHaveAttribute(
      "href",
      "/pricing",
    );
  });

  it("brand tắt billing: drawer KHÔNG có Bảng giá (cùng luật với desktop)", async () => {
    mockBrand.mockReturnValue({ flags: { billing: false } });
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Mở menu", hidden: true }));
    expect(screen.queryByRole("link", { name: "Bảng giá" })).not.toBeInTheDocument();
    // …nhưng phần còn lại của drawer vẫn dùng được — tắt billing không được
    // làm hỏng cả điều hướng.
    expect(screen.getByRole("link", { name: "Toán học" })).toBeInTheDocument();
  });

  it("student role + billing=true: drawer KHÔNG có Bảng giá (pricing là teacher-only)", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    mockAuth.mockReturnValue({ user: { role: "student" } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Mở menu", hidden: true }));
    expect(screen.queryByRole("link", { name: "Bảng giá" })).not.toBeInTheDocument();
    // Phần còn lại của drawer vẫn dùng được.
    expect(screen.getByRole("link", { name: "Toán học" })).toBeInTheDocument();
  });

  it("chưa có môn nào: drawer vẫn dùng được, có trạng thái trống + cấp học", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={[]} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Mở menu", hidden: true }));
    expect(screen.getByText("Chưa có môn học nào để khám phá.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tiểu học" })).toBeInTheDocument();
  });

  it("bấm một link thì drawer đóng", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Mở menu", hidden: true }));
    await user.click(screen.getByRole("link", { name: "Toán học" }));

    // Nội dung biến mất SAU transition thoát của MUI `Drawer` (hành vi thật của
    // thư viện, không phải bug) — phải `waitFor`, assert ngay lập tức sẽ đỏ oan
    // và dụ người sau "sửa" component cho chiều test.
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Toán học" })).not.toBeInTheDocument(),
    );
    // Chỉ SAU khi drawer thoát xong mới truy vấn được nút: `Modal` của MUI đặt
    // `aria-hidden` lên phần còn lại của app trong suốt lúc mở VÀ lúc đang
    // thoát, nên nút hamburger nằm ngoài cây khả truy cập trước thời điểm này.
    expect(screen.getByRole("button", { name: "Mở menu", hidden: true })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("đổi locale sang en: nhãn đổi, slug trong link KHÔNG đổi", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderMobileNav groups={GROUPS} />, { locale: "en" });
    await user.click(screen.getByRole("button", { name: "Open menu", hidden: true }));
    expect(screen.getByRole("link", { name: "Mathematics" })).toHaveAttribute(
      "href",
      "/courses/category/toan",
    );
  });
});
